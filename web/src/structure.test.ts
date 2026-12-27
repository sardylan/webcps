// The source follows the addresses of the pages: src/ (home and what every radio shares), src/<brand>/
// (what the brand's radios share) and src/<brand>/<radio>/.

import { globSync, readFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRANDS, brandPath, devicePath, DEVICES, OPEN_DEVICES } from './devices'

const pages: [path: string, script: string, title: string][] = [
  ['index', '/src/index.tsx', 'WebCPS · '],
  ...BRANDS.map((b): [string, string, string] => [brandPath(b), `/src/${brandPath(b)}/index.tsx`, `${b.name} radios · WebCPS`]),
  ...OPEN_DEVICES.map((d): [string, string, string] => [
    devicePath(d),
    `/src/${devicePath(d)}/index.tsx`,
    `${d.brand.name} ${d.name} editor · WebCPS`,
  ]),
  ['radioddity/gd88-ids', '/src/radioddity/gd88/ids.tsx', 'Radioddity GD-88 radio IDs · WebCPS'],
  ['anytone/d878uvii-ids', '/src/anytone/d878uvii/ids.tsx', 'AnyTone AT-D878UVII Plus radio IDs · WebCPS'],
  ['anytone/d878uvii-pictures', '/src/anytone/d878uvii/pictures.tsx', 'AnyTone AT-D878UVII Plus pictures · WebCPS'],
  ['radioddity/gd88-startup', '/src/radioddity/gd88/startup.tsx', 'Radioddity GD-88 startup image · WebCPS'],
]

describe('pages', () => {
  it.each(pages)('%s.html opens its own script', (path, script, title) => {
    const html = readFileSync(`${path}.html`, 'utf8')
    expect(html).toContain(`src="${script}"`)
    expect(html).toContain(`<title>${title}`)
    expect(globSync(`.${script}`)).toHaveLength(1)
    // It can be installed as an app from any page.
    expect(html).toContain('<link rel="manifest" href="/manifest.webmanifest" />')
  })
})

describe('the app', () => {
  it('has the icons its manifest names, and the headers let browsers read it', () => {
    const { icons } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8')) as { icons: { src: string; sizes: string }[] }
    expect(icons.length).toBeGreaterThan(0)
    for (const { src, sizes } of icons) {
      const png = readFileSync(`public/${src}`)
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, src).toBe(sizes)
    }
    expect(readFileSync('public/_headers', 'utf8')).toMatch(/Content-Security-Policy:.*manifest-src 'self'/)
  })
})

/** The brand and radio a source file belongs to; none for what every radio shares. */
const ownerOf = (file: string): string[] => {
  const [brand = '', radio = ''] = file.split('/').slice(1)
  return !BRANDS.some((b) => b.id === brand) ? [] : DEVICES.some((d) => d.brand.id === brand && d.id === radio) ? [brand, radio] : [brand]
}

describe('source folders', () => {
  it('import only from their own level and the ones above', () => {
    const wrong = globSync('src/**/*.{ts,tsx}').flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/(?:from|import) '(\.[^']*)'/g)]
        .map(([, target = '']) => normalize(join(dirname(file), target)))
        // The list of brands is the only shared file that names them.
        .filter((target) => !(file === 'src/devices.ts' && /^src\/[^/]+\/devices\.ts$/.test(target)))
        .filter((target) => ownerOf(target).some((part, level) => ownerOf(file)[level] !== part))
        .map((target) => `${file} imports ${target}`),
    )
    expect(wrong).toEqual([])
  })
})

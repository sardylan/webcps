import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { BRANDS, brandPath, devicePath, DEVICES } from '../devices'

describe('pages', () => {
  it.each(BRANDS.map((b) => [brandPath(b), b] as const))('%s lists its brand', (path, brand) => {
    expect(readFileSync(`${path}.html`, 'utf8')).toContain(`data-brand="${brand.id}"`)
  })

  it.each(DEVICES.filter((d) => d.status === 'ready').map((d) => [devicePath(d), d] as const))('%s opens its radio', (path, device) => {
    const html = readFileSync(`${path}.html`, 'utf8')
    expect(html).toContain(`<title>${device.brand.name} ${device.name} editor · WebCPS</title>`)
    expect(html).toContain(`src="/src/pages/${path}.tsx"`)
    expect(existsSync(`src/pages/${path}.tsx`)).toBe(true)
  })
})

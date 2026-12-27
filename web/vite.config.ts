import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { defineConfig } from 'vitest/config'
import pkg from './package.json' with { type: 'json' }
import { lastReleases } from './src/changelog.ts'
import { BRANDS, brandPath, devicePath, OPEN_DEVICES } from './src/devices.ts'

// One HTML file, with its own script, for the home page, each brand and each radio, and for the radio IDs
// of the GD-88 and the AT-D878UVII Plus and the startup image of the GD-88. The build fails when one is missing.
const PAGES = ['index', ...BRANDS.map(brandPath), ...OPEN_DEVICES.map(devicePath), 'radioddity/gd88-ids', 'radioddity/gd88-startup', 'anytone/d878uvii-ids', 'anytone/d878uvii-pictures'].map(
  (path) => `${path}.html`,
)

/** Writes sw.js, the service worker, with every file of the site and a version made from their content. */
const offline = (): Plugin => ({
  name: 'webcps-offline',
  apply: 'build',
  closeBundle() {
    const dist = new URL('dist/', import.meta.url)
    const files = readdirSync(dist, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && entry.name !== 'sw.js')
      .map((entry) => `${entry.parentPath}/${entry.name}`.slice(fileURLToPath(dist).length).replace(/^\//, ''))
      .sort()
    const hash = createHash('sha256')
    for (const file of files) {
      hash.update(file).update(readFileSync(new URL(file, dist)))
    }
    const build = {
      version: hash.digest('hex').slice(0, 16),
      // The pages by their address: servers redirect the one with .html, and a redirect cannot be kept.
      files: files.filter((file) => file !== '_headers').map((file) => (file === 'index.html' ? './' : file.replace(/\.html$/, ''))),
    }
    const worker = readFileSync(new URL('src/offline.worker.js', import.meta.url), 'utf8')
    writeFileSync(new URL('sw.js', dist), worker.replace('__BUILD__', JSON.stringify(build)))
  },
})

// The page has no backend, so the version and the last changes, shown from the footer, are the ones of
// package.json and CHANGELOG.md, built into the page.
export default defineConfig({
  // The dev and preview servers use HTTPS with a self-signed certificate: reading from the
  // radio uses Web Serial, which browsers offer only to secure pages, also when the page is
  // opened from another computer of the network.
  plugins: [react(), basicSsl(), offline()],
  base: './',
  // Several pages: an unknown address is an error, not the home page.
  appType: 'mpa',
  build: {
    // Small pictures stay files: the site's security policy allows no picture written inside the code.
    assetsInlineLimit: 0,
    rolldownOptions: { input: PAGES },
  },
  // The dev server listens on every address, so the page can be opened from other computers.
  server: {
    host: true,
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __CHANGELOG__: JSON.stringify(lastReleases(readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8'), 5)),
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})

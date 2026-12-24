import basicSsl from '@vitejs/plugin-basic-ssl'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import pkg from './package.json' with { type: 'json' }
import { BRANDS, brandPath, devicePath, DEVICES } from './src/devices.ts'

// One HTML file, with its own script, for the home page, each brand and each radio. The build
// fails when one is missing.
const PAGES = ['index', ...BRANDS.map(brandPath), ...DEVICES.filter((d) => d.status === 'ready').map(devicePath)].map(
  (path) => `${path}.html`,
)

// The page has no backend, so the version shown in the footer is the one of
// package.json, built into the page (doc/architecture.md).
export default defineConfig({
  // The dev and preview servers use HTTPS with a self-signed certificate: reading from the
  // radio uses Web Serial, which browsers offer only to secure pages, also when the page is
  // opened from another computer of the network.
  plugins: [react(), basicSsl()],
  base: './',
  // Several pages: an unknown address is an error, not the home page.
  appType: 'mpa',
  build: {
    rolldownOptions: { input: PAGES },
  },
  // The dev server listens on every address, so the page can be opened from other computers.
  server: {
    host: true,
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
})

# Development

The application is in `web/`: React, TypeScript and Vite, with no backend. The code layout, the rules
and the steps to add a radio are in [`AGENTS.md`](AGENTS.md).

## Running it

Use npm and the Node.js version of `web/.nvmrc`:

```bash
cd web && nvm use && npm ci
```

```bash
npm run dev
```

Open https://localhost:5173 and accept the browser's warning once: the server uses HTTPS with a
self-signed certificate, because browsers allow the radio's cable (Web Serial) only on secure pages.
It listens on every address, so other computers of the network can open the page too.

## Checks

Before every commit, in `web/`:

```bash
npm run lint && npm test && npm run build
```

## Building and hosting

`npm run build` writes the site to `web/dist/`. Any static web server can serve it, also from a
folder:

- Use HTTPS, or the *Radio* buttons do not appear.
- Make the server look for the `.html` file of an address, because the pages link to each other
  without it. With nginx: `try_files $uri $uri.html $uri/ =404;`.

| Address | Page |
|---------|------|
| `/` | the home page, with every radio |
| `/<brand>` | the home page, with one brand selected |
| `/<brand>/<radio>` | the editor of one radio |

## App and use without internet

`web/public/manifest.webmanifest` lets browsers install the site as an app. The build also writes
`sw.js`, a service worker made from `web/src/offline.worker.js`, which keeps every file of the site in
the browser and opens it from there:

- A new version is downloaded whole, next to the old one. The page then offers to reload, and never
  does it by itself; otherwise the new version starts once every page of the site is closed.
- The dev server has no service worker. To try it, build the site and serve `web/dist/` on
  `http://localhost`, or on HTTPS with a certificate the browser trusts: browsers refuse a service
  worker behind a self-signed one.
- The page may connect to nothing. Only `sw.js` may, to the site itself (`web/public/_headers`).
- Do not just remove `sw.js` to go back: browsers that have it keep the old site. Publish one that
  removes its files and unregisters itself.

## Publishing

https://webcps.net is on Cloudflare, as static files without server code (`web/wrangler.jsonc`; the
response headers are in `web/public/_headers`). The workflow `publish.yml` publishes a release tag
`vX.Y.Z`: it checks that the tag is on `main` and matches the version in the code, runs the tests, and
uploads the site. Pre-releases are tested but not published.

To publish an earlier version again:

```bash
gh workflow run publish.yml --ref v1.2.3
```

It needs two secrets in the GitHub environment `production`:

| Secret | Content |
|--------|---------|
| `CLOUDFLARE_API_TOKEN` | API token from Cloudflare's *Edit Cloudflare Workers* template, limited to one account and to the domain |
| `CLOUDFLARE_ACCOUNT_ID` | the account that has the domain |

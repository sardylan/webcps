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

## Translating

Each `locales/` folder in `web/src/` has one JSON file per language, with the same keys as `en.json`.
Keep the placeholders (`{{brand}}`) and the tags (`<strong>`); leave out what you cannot translate, and
English is shown there. `npm test` checks the files and lists what is missing.

To add a language, add its files, its name to `LANGUAGES` in `web/src/i18n.ts` and its flag in
`web/src/ui/LanguageSwitch.tsx`.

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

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
| `/<brand>` | the radios of one brand |
| `/<brand>/<radio>` | the editor of one radio |

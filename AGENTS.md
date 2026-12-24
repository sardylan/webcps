# AGENTS.md

Instructions for AI coding agents working in this repository. The key words MUST, MUST NOT,
SHOULD and MAY are used as in RFC 2119.

## The project

WebCPS is a **Web CPS**: a web portal to program radios directly from the browser, through the
radio's cable (Web Serial) or from a file. It is a **static web application with no backend**
(React + TypeScript + Vite, in `web/`). [`RADIO.md`](RADIO.md) lists the supported radios, and
[`DEVELOP.md`](DEVELOP.md) says how to run, check and host it.

| Path | Content |
|------|---------|
| `web/index.html`, `web/<brand>.html`, `web/<brand>/<radio>.html` | the pages: home, one per brand, one per radio |
| `web/src/pages/` | the script of each page |
| `web/src/devices.ts` | the brands, the radios, and the addresses of their pages |
| `web/src/codec/` | pure functions that read and write a radio's image: no React, no DOM |
| `web/src/serial/` | Web Serial and the cable protocol of each radio |
| `web/src/ui/` | React components; the editor is shared, and each radio implements `RadioModel` (`model.ts`) in `ui/<radio>/model.tsx` |

## Rules

- The user's files MUST stay in the browser: no upload, no analytics, no backend.
- A codec MUST change only the bits whose meaning is known, and keep every other byte as read.
- Writing to a radio can erase its memory: a change to a cable protocol MUST be tested against
  the simulated radio, and SHOULD be checked on a real one before a release.
- Local storage holds display settings and the last radio's identification, never the loaded
  image. Keys are versioned (`webcps.<name>.v1`) and every access is guarded.
- Pages link to each other relatively and without `.html`. The version shown is the one of
  `web/package.json`.
- Tests MUST NOT use dumps of real radios, which hold personal data (callsigns, positions, stations
  heard). They use images made up in code (`sample.test-helper.ts` of each radio), with `N0CALL` as
  the callsign.
- Documents, code and comments MUST be in English.

**To add a radio:** its codec, protocol and model, an entry in `devices.ts`,
`web/<brand>/<radio>.html` and `web/src/pages/<brand>/<radio>.tsx`. **To add a brand:** an entry in
`devices.ts` and `web/<brand>.html`. Both also go in [`RADIO.md`](RADIO.md).

## Tools and checks

- npm only, with the Node.js version of `web/.nvmrc`; install with `npm ci`.
- TypeScript is `strict`; lint warnings are errors.
- Before every commit, in `web/`: `npm run lint && npm test && npm run build`.

## Git

Branches, commit messages and versions MUST follow [`CONTRIBUTING.md`](CONTRIBUTING.md): Gitflow with
pull requests on GitHub, Conventional Commits and Semantic Versioning. `main` and `develop` MUST NOT
be pushed to directly, unless the owner asks for it.

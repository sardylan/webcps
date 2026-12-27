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
| `web/index.html`, `web/<brand>.html`, `web/<brand>/<radio>.html` | the pages: home, one per brand (the home page with the brand selected), one per radio; `web/radioddity/gd88-ids.html` and `gd88-startup.html` are the GD-88's list of radio IDs and startup image, and `web/anytone/d878uvii-ids.html` and `d878uvii-pictures.html` the AT-D878UVII Plus's list of radio IDs and pictures |
| `web/src/` | the home page, and the code every radio shares |
| `web/src/<brand>/` | the brand's page, its list of radios (`devices.ts`), and the code its radios share |
| `web/src/<brand>/<radio>/` | the radio's page, and its own code |
| `doc/` | documents for who develops: `doc/guidelines/` holds the rules |

The source follows the addresses of the pages. At each level `index.tsx` is the script of the page, and
the code is in the same folders, where there is any:

| Folder | Content |
|--------|---------|
| `codec/` | pure functions that read and write a radio's image: no React, no DOM |
| `serial/` | Web Serial and the cable protocols |
| `locales/` | the texts, one JSON file per language |
| `ui/` | React components; the editor is shared, and each radio implements `RadioModel` (`web/src/ui/model.ts`) in its `ui/model.ts` |

## Rules

- The user's files MUST stay in the browser: no upload, no analytics, no backend. The service worker
  (`web/src/offline.worker.js`) keeps only the site's own files, and a new version MUST NOT reload a page
  by itself.
- Every radio MUST follow [`doc/guidelines/radio.md`](doc/guidelines/radio.md), such as the controls that each table
  of items has. Read it before adding a radio or changing a page of one.
- A codec MUST change only the bits whose meaning is known, and keep every other byte as read.
- Writing to a radio can erase its memory: a change to a cable protocol MUST be tested against
  the simulated radio, and SHOULD be checked on a real one before a release.
- Local storage holds display settings and the last radio's identification, never the loaded
  image. Keys are versioned (`webcps.<name>.v1`) and every access is guarded.
- Code MUST be in the folder of what it belongs to: a radio, else its brand, else `web/src/`. It
  imports only from its own level and the ones above, never from another brand or radio; a test checks
  it. Only `web/src/devices.ts` names the brands.
- Pages link to each other relatively and without `.html`. The version shown is the one of
  `web/package.json`.
- A change that users will notice MUST be in [`CHANGELOG.md`](CHANGELOG.md), under *Unreleased*. The site
  shows its last five versions (`web/src/changelog.ts`), as plain text: no Markdown inside an item.
- Tests MUST NOT use dumps of real radios, which hold personal data (callsigns, positions, stations
  heard). They use images made up in code (`sample.test-helper.ts` of each radio), with `N0CALL` as
  the callsign.
- Documents, code and comments MUST be in English. The page's texts are in `locales/` and are drawn by
  key with react-i18next (`web/src/i18n.ts`): a text MUST be in `en.json`, a whole sentence with
  placeholders. Other languages MAY lack it, and English is shown instead. A codec or a protocol MUST
  return a key and its values (`Message`), never a sentence. What the radio itself shows (`ADMS`,
  `-WAIT-`, values such as `AUTO`) and frequencies are not translated. A test checks that no text is
  written in a component, and that each key exists and is used.

**To add a radio:** its folder `web/src/<brand>/<radio>/` (codec, protocol, model, texts and `index.tsx`), an
entry in the brand's `devices.ts`, and `web/<brand>/<radio>.html`. **To add a brand:** its folder
`web/src/<brand>/` (`devices.ts` and `index.tsx`), its lists in `web/src/devices.ts`, and
`web/<brand>.html`. Both also go in [`RADIO.md`](RADIO.md).

## Tools and checks

- npm only, with the Node.js version of `web/.nvmrc`; install with `npm ci`.
- TypeScript is `strict`; lint warnings are errors.
- Before every commit, in `web/`: `npm run lint && npm test && npm run build`.

## Git

Branches, commit messages and versions MUST follow [`CONTRIBUTING.md`](CONTRIBUTING.md): Gitflow with
pull requests on GitHub, Conventional Commits and Semantic Versioning. `main` and `develop` MUST NOT
be pushed to directly, unless the owner asks for it. Work on a radio MUST be on its own branch,
`feature/radio-<brand>-<name>`, as [`doc/guidelines/radio.md`](doc/guidelines/radio.md) says.

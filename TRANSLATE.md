# Translating

The site is in English and Italian. Corrections and new languages are welcome, and you need no
programming to correct a text.

## Where the texts are

Each folder has one file per language, named with its code (`en.json`, `it.json`):

| Folder in `web/src/` | Texts |
|----------------------|-------|
| `locales/` | the home page, the disclaimer, and what every radio's editor shares |
| `<brand>/locales/` | the descriptions of the brand's radios, and what they share |
| `<brand>/<radio>/locales/` | one radio: its instructions, settings, menus and errors |

`en.json` is the original. A text that another language lacks is shown in English.

## Correcting a text

Change only the text on the right, never the key on the left:

```json
"choose": "Seleziona una radio",
```

- Keep the placeholders (`{{brand}}`) and the tags (`<strong>`). They can move within the sentence.
- Keys that end in `_one` and `_other` are the singular and the plural of the same text.
- `\n` starts a new line only in the tooltips and in the WebSerial warning of the home page.
- Leave out a text you cannot translate, rather than guess.
- Take care with the cable instructions (`cable`, `guide`): a wrong step can spoil a radio's memory.

## What stays as it is

- What the radio shows on its display, such as `ADMS`, `-WAIT-`, `AUTO` and the names of its menus.
- Frequencies, with the decimal point: `6.25 kHz`.
- In Italian, also *Disclaimer* and the squelch types (*Tone SQL*, *DCS enc*…).

## Adding a language

1. In each folder above, add a file named with the two-letter code of the language, such as `fr.json`.
   Start with `web/src/locales/`: the others can come later.
2. Add the language, by its own name, to `LANGUAGES` in `web/src/i18n.ts`.
3. Draw its flag in `FLAGS` in `web/src/ui/LanguageSwitch.tsx`.

The site then offers it in the menu, and picks it by itself for browsers in that language.

The tests accept only the plural forms English has. For a language with more, such as Polish, open an
[issue](https://github.com/sardylan/webcps/issues) first.

## Checking and sending it

[`DEVELOP.md`](DEVELOP.md) says how to run the site. In `web/`, `npm test` finds wrong keys and lost
placeholders or tags, and lists the texts still missing.

Send the change as a pull request, as [`CONTRIBUTING.md`](CONTRIBUTING.md) says, or propose the text in
an issue.

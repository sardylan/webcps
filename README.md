# WebCPS

A static web application to edit the memory channels and settings of Yaesu radios, in the
browser: the file is never uploaded anywhere.

| Radio | Status |
|-------|--------|
| **FTM-100D** | supported: SD-card backups and the PC cable, both checked on a radio (below) |
| **FT-70D** | supported: the USB cable, checked on a radio, and `.img` and `.ft70d` files (below) |

## Using the page

- **Pages.** Each radio has a page of its own, which can be bookmarked. The site's name, at the
  upper left of every page, goes back to the home page:

  | Address | Page |
  |---------|------|
  | `/` | the home page: every radio; the one used last is marked |
  | `/yaesu` | one brand's radios |
  | `/yaesu/ft70d`, `/yaesu/ftm100d` | the editor of one radio, with a button back to its brand |

  The same addresses with `.html` at the end work too.
- **Disclaimer.** On the first visit, whichever page is opened, a disclaimer is shown and must
  be accepted once: the software comes as is, and using it, above all writing to a radio, is at
  your own risk. The *Disclaimer* link at the bottom shows it again.
- **Editor.** The same for every radio: one tab per list of channels, and a *Radio settings*
  tab. Click a channel to edit it; changed channels are marked, and each can be reverted.
- **Toolbar.** The buttons are in two groups:
  - **File** (this computer): *Open…* (or drop a file on the page), and one *Save* button per
    file format of the radio. The number of changes not yet saved is shown next to them, and
    leaving the page with unsaved changes asks first.
  - **Radio** (through the cable, in Chrome, Edge or Opera on a computer): *Read…* and
    *Write…*. A dialog guides you through the cable, the port and the keys on the radio.
- **Privacy.** Files, display settings and the identification of the last FT-70D read are kept
  in this browser only.

## FTM-100D

1. On the radio, write a backup to the SD card (Setup menu *11 SD → 1 BACKUP → Write to SD*,
   ALL or MEMORY).
2. Open `CLNFTM100D.dat` (full) or `MEMFTM100D.dat` (memory) from the card's
   `FTM100D/BACKUP/…` folder in the application, edit the channels, and use *Save .dat*.
3. Copy the saved file back to the same folder and restore it from the radio
   (*Read from SD*). Keep a copy of the original file first.

A third tab, *Radio settings*, edits the settings of a full image: the digital and APRS
callsigns, the APRS SSID and symbols, the SmartBeaconing profiles, and about 60 Setup-menu
settings (display, TX/RX, signaling, scan, configuration, data and APRS menus). The active
bands, VFOs, manual position and WIRES-X frequency are shown read-only. Every other setting is kept exactly as
read.

In Chrome, Edge or Opera on a computer, the memory can also be read from and written to the
radio through its PC cable (*Radio → Read…*, *Radio → Write…*). The dialog guides the user
through the cable, the port and the radio's menu. Any full image can be written: one read from
the radio or a `CLN…` backup; the radio keeps its own adjustment data. An image read from the
radio cannot be saved as `.dat`: the radio does not send its adjustment data over the cable, so
it is not a complete SD-card backup. The transfer was
checked both ways on an FTM-100D.

Every slot (A-1…A-500, B-1…B-500 and the PMS scan limits LP1/UP1…LP9/UP9 of both sides) can be edited, and enabled
or disabled: a disabled channel keeps its data and comes back unchanged when enabled again.
Only the channel fields whose format is understood are edited; every other byte of the file is
kept as it was.

## FT-70D

The FT-70D's memory is read and written through a USB cable plugged into the radio's own USB
port (*Radio → Read…*, *Radio → Write…*):

1. Turn the radio off, then hold **AMS** while turning it on: **ADMS** appears. Do this before
   **every** transfer: a radio that has already sent once sends its memory in another form,
   which the page refuses.
2. Choose the port in the dialog (the radio's USB port exists only while the radio is on).
3. To read, press *Start reading*, then **BAND** on the radio. To write, press **MODE** on the
   radio first (**-WAIT-**), then *Start writing*. A transfer takes about 20 seconds.

The memory can be saved in two formats, and both can be opened, as can bare 65,216-byte
memory buffers:

- *Save .img*: the radio's own format, which this page and CHIRP open;
- *Save .ft70d*: a document holding the same memory. One opened from disk keeps its comments;
  any other is saved with none.

Before the memory, the radio is sent an identification of its version (region and options).
An `.img` file holds the one of the radio it was read from, and a
`.ft70d` file may hold one too. For a file without one, the page uses the identification of the last radio
it read, so such a file can be written only after reading a radio once. When the file's
identification differs from the last radio read, the page warns, when opening the file and
before writing: the radio waiting to receive sends nothing, so the page cannot check the radio
itself. The same file can be written to several radios of the same version, changing only the
callsign in between.

The tabs list the 900 memories, the 50 PMS pairs (L1/U1…), the 99 skip-search memories and the
12 home channels. Every field of a channel is edited, including the digital mode (analog, DN,
VW, AMS), which the FT-70D stores per memory. The *Radio settings* tab edits the digital
callsign, the opening message and about 45 Setup-menu settings.

The names and order of the values follow the open-source CHIRP driver. The transfer was checked
both ways on an FT-70D: an image written and read back is identical, and a channel changed in
the page shows on the radio. Some value lists (a few squelch types, the beep level and two
ON/OFF settings) are still to be checked on a radio.

## Development

The application is in `web/` (React + TypeScript + Vite). Use the Node.js version of
`web/.nvmrc`:

```bash
cd web && nvm use && npm ci
```

```bash
npm run dev
```

The dev server uses HTTPS with a self-signed certificate (Web Serial, used to read from and
write to the radio, needs a secure page): open https://localhost:5173 and accept the browser's warning once.

```bash
npm run lint && npm test && npm run build
```

The production build is in `web/dist/`: serve it with any static web server, over HTTPS so
that the *Radio* buttons are available. The pages link to each other without `.html`, so the
server must look for that file: with nginx, `try_files $uri $uri.html $uri/ =404;`.

## Contributing

- Branches follow Gitflow: work starts from `develop` and comes back through a pull request on
  GitHub; `main` holds the released code.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org).
- Versions follow [Semantic Versioning](https://semver.org); a release is a tag `vX.Y.Z` on
  `main`.

## License

Copyright (C) 2026 Luca Cireddu <sardylan@gmail.com>

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU Affero General Public License as published by the Free Software Foundation, either version
3 of the License, or (at your option) any later version ([`LICENSE.md`](LICENSE.md)). It is
distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the
implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. Anyone who runs a
modified version of this page for others to use, also as a website, must offer them its source
code.

The licence covers this project's own work only. The names Yaesu, FTM-100D and FT-70D belong to
their owners.

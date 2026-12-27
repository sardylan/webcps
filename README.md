# WebCPS

WebCPS is a **Web CPS** (Customer Programming Software): a web portal to program radios directly
from the browser, with nothing to install. It is at **https://webcps.net**.

- **Read and write the radio** through its cable, in Chrome, Edge, Opera or Firefox on a computer.
- **Open and save files**: radio memory images and backups, in any modern browser.
- **Edit** the memory channels and the radio's settings.
- **Private**: no data is uploaded; everything is processed locally in your browser.

The supported brands and radios, with a guide for each, are in [`RADIO.md`](RADIO.md).

## Using it

1. Choose your radio on the home page. Each radio has a page of its own, which can be bookmarked.
2. Load its memory: *Radio → Read…* through the cable, or *File → Open…*.
3. Edit the channels and the settings. Changes are marked, and each can be reverted.
4. Send it back with *Radio → Write…*, or keep it with *File → Save*.

The site can also be installed as an app, with an icon and a window of its own, from the browser's
menu: *Install* in Chrome and Edge, *Add to Dock* in Safari on a Mac, *Add to Home Screen* on a phone.
After the first visit it also opens without internet, in the browser too.

**Save a copy of your radio's memory before writing to it.** The software comes as is, and you use
it at your own risk.

## Documents

| File | Content |
|------|---------|
| [`RADIO.md`](RADIO.md) | supported brands and radios |
| [`CHANGELOG.md`](CHANGELOG.md) | what changed in each version |
| [`DEVELOP.md`](DEVELOP.md) | running, testing, building and hosting |
| [`TRANSLATE.md`](TRANSLATE.md) | correcting a translation or adding a language |
| [`CONTRIBUTING.md`](CONTRIBUTING.md) | how to contribute: branches, commits, versions |
| [`SECURITY.md`](SECURITY.md) | how to report a security problem |
| [`AGENTS.md`](AGENTS.md) | instructions for AI coding agents, with the code layout and rules |
| [`doc/`](doc/) | more documents: [`doc/guidelines/radio.md`](doc/guidelines/radio.md) has the rules that every radio follows |

## License

Copyright (C) 2026 Luca Cireddu <sardylan@gmail.com>

This program is free software: you can redistribute it and/or modify it under the terms of the
GNU Affero General Public License as published by the Free Software Foundation, either version
3 of the License, or (at your option) any later version ([`LICENSE.md`](LICENSE.md)). It is
distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the
implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. Anyone who runs a
modified version of this page for others to use, also as a website, must offer them its source
code.

The licence covers this project's own work only. The names of the brands and radios belong
to their owners. The pictures of the APRS symbols are the
[aprs.fi symbol set](https://github.com/hessu/aprs-symbols) by Heikki Hannikainen, OH7LZB, whose
[copyright file](https://github.com/hessu/aprs-symbols/blob/master/COPYRIGHT.md) tells what is known
of the source and licence of each.

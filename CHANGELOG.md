# Changelog

What changes for the users of WebCPS, newest version first. Versions follow
[Semantic Versioning](https://semver.org), and the format is the one of
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The website shows the last five versions.

## [Unreleased]

### Added

- AnyTone AT-D878UVII Plus: write the memory to the radio using its USB cable. Only the parts that differ are written, and a writing that stops before its end should leave the radio with its old memory once it is turned off and on. So far only small changes were written to a real radio: read the radio and save its .bin file first. The list of all radio IDs and the pictures cannot be written yet.
- AnyTone AT-D878UVII Plus: open the .rdt files of version 4.00 of the radio's own program, and save the memory as one. The list of digital contacts is not read, and is not in the saved file.
- AnyTone AT-D878UVII Plus: the color code for transmitting of each channel, on a radio whose firmware has it.

### Fixed

- AnyTone AT-D878UVII Plus: an AES key with fewer than 64 digits, and the 5-tone codes sent at the start and the end of a call, are now stored as the radio does. Check the ones you saved in a file with version 0.9.0: they must be typed again.

## [0.9.0] - 2026-12-27

### Added

- AnyTone AT-D878UVII Plus, in beta: read the radio using its USB cable, save the memory as a .bin file and open it again, and change its channels, zones, talk groups, receive groups, scan lists, radio IDs, settings, melodies, APRS, quick messages, startup text and password, roaming, encryption keys, hot keys, signalling codes and FM radio stations. The saved file holds the encryption keys and the startup password: keep it private. Only what is in use is read, so it takes a few seconds. Writing to the radio is not available yet.
- AnyTone AT-D878UVII Plus: its tables have the same controls as the ones of the other radios: add, remove, checkboxes, moving with buttons or by dragging, revert all changes and delete all. Whatever refers to a moved item, such as a zone, a channel or a setting, follows it. AES and ARC4 keys cannot be moved, because other radios find a key by its number.
- AnyTone AT-D878UVII Plus: a page for the list of all radio IDs, to read it from the radio, search and change it, and export and import it as CSV. Writing is not available yet.
- AnyTone AT-D878UVII Plus: a page for the startup image and the standby backgrounds, to read them from the radio, fit a picture to their size and export it as PNG. It was not checked with a picture of a real radio, and writing is not available yet.
- Radioddity GD-88 and AnyTone AT-D878UVII Plus: the page of the radio IDs can make the list from the one of RadioID.net, with all the countries or only the ones you choose, and tells whether it fits in the radio. For the GD-88 it also asks whether to keep every field or only the callsigns. You download the file from RadioID.net and open it in the page, because that site does not let other pages read its files.
- The countries of the list of radio IDs can be searched by name.

### Changed

- Radioddity GD-88: writing the list of all radio IDs was checked on a real radio, with a full list, and so was adding and removing contacts. The page now gives the right times for writing the list.

### Fixed

- Radioddity GD-88: writing the startup image now works. It needs the radio in update mode, and the page says how to turn it on. Before, the radio stopped after the first page and kept its picture.

## [0.8.0] - 2026-12-27

### Added

- Every table of items (channels, zones, contacts, lists and their members) now has the same controls: add, remove, checkboxes to act on several items at once, moving with buttons or by dragging, revert all changes and delete all. The last two always ask for confirmation. The list of all radio IDs has them too, except moving, because the radio needs it sorted.
- Yaesu FT-70D and FTM-100D: channels can be moved, removed, and switched on or off several at a time. On the FT-70D the memory banks and the priority channel follow the memories that are moved.
- Radioddity GD-88: contacts can be added and removed, and RX groups and scan lists can be moved and removed. This was not tried on a real radio yet.

### Changed

- Radioddity GD-88: zones and lists are now shown as tables, with the channels or members of the chosen one below, and changes to contacts and lists are kept as soon as they are typed, without a Save button.

## [0.7.0] - 2026-12-26

### Added

- Radioddity GD-88: write the memory to the radio using the programming cable: channels, zones, contacts, lists and settings. Read the radio and save its .bin file first. After writing, the radio restarts: wait about 30 seconds before reading it again.

## [0.6.0] - 2026-12-26

### Added

- Radioddity GD-88, in beta: read the radio using the programming cable, open and save its .bin files, and change its channels, contacts, RX groups, scan lists and settings, add, remove and reorder its zones and channels, and reorder its contacts. Writing this memory to the radio is not available yet.
- Radioddity GD-88: the TX frequency of a channel can be typed as a shift from the RX one, such as -0.6 or +7.6.
- Radioddity GD-88: the APRS symbol can be chosen by its picture, besides typing its two characters.
- Radioddity GD-88: a page for the startup image, to read it from the radio, save it as PNG, and write another picture. Writing was not tried on a real radio yet.
- Radioddity GD-88: a page for the list of all radio IDs, to read it from the radio, search and change it, export and import it as CSV, and write it to the radio. Writing was not tried on a real radio yet. Reading stops where the list ends, and tells a full list from a simple one, with callsigns only.
- While reading or writing a radio, the time passed, the time left and the expected end are shown.

### Changed

- The editor asks before opening another tab when settings typed in the open one were not saved.

## [0.5.0] - 2026-12-26

### Added

- FTM-100D: the APRS symbols can be chosen by their picture, besides typing their two characters.

## [0.4.1] - 2026-12-26

### Fixed

- FT-70D: the steps to read and write the radio now say to remove its power first, without which the transfer fails.

## [0.4.0] - 2026-12-25

### Added

- The website in Italian, with a menu to change language in the upper right corner of each page.
- FT-70D: bank names, DTMF memories, the password, and the automatic step and mode of a channel.
- A window with the changes of the last versions, from the bottom of each page.
- The website can be installed as an app from the browser.
- After the first visit the website opens without internet, and tells when a new version is ready.

### Changed

- FT-70D: names and the opening message are limited to the 6 capital characters the radio shows.
- The WebSerial warning is shorter, with the details when the mouse is over it.

### Fixed

- FT-70D: reading the radio through its own USB port no longer loses data. On a Mac it needs Firefox.

## [0.3.0] - 2026-12-25

### Added

- Search for a radio by brand or model on the home page, and filter the list by brand.
- A warning on the home page when the browser does not support WebSerial.

### Fixed

- Coloured buttons and labels are easier to read, in the light and dark themes.

## [0.2.0] - 2026-12-25

### Added

- A confirmation before leaving the page, opening a file or reading the radio with unsaved changes.

## [0.1.1] - 2026-12-25

### Added

- A link to the source code at the bottom of each page.

## [0.1.0] - 2026-12-25

### Added

- First version: edit the memory channels and the settings of the Yaesu FTM-100D and FT-70D, from a
  file or through the radio's cable.

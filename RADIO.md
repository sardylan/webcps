# Supported radios

| Brand | Radio | Kind | Cable | Files | Page |
|-------|-------|------|-------|-------|------|
| Yaesu | [FTM-100D](#yaesu-ftm-100d) | mobile, dual band, C4FM | read and write | `.dat` (SD-card backup) | `/yaesu/ftm100d` |
| Yaesu | [FT-70D](#yaesu-ft-70d) | handheld, dual band, C4FM | read and write | `.img`, `.ft70d` | `/yaesu/ft70d` |
| Radioddity | [GD-88](#radioddity-gd-88) (beta) | handheld, dual band, DMR | read and write | `.bin` | `/radioddity/gd88` |
| AnyTone | [AT-D878UVII Plus](#anytone-at-d878uvii-plus) (beta) | handheld, dual band, DMR | read and write | `.bin`, `.rdt` | `/anytone/d878uvii` |

The transfers of the Yaesu radios were checked on a real radio, reading and writing. The cable needs
Chrome, Edge, Opera or Firefox on a computer; files work in any modern browser.

Only the fields whose meaning is known are edited; every other byte is kept as read. A channel
switched off keeps its data and comes back unchanged when switched on again; one that is removed does not.

Every table of items has the same controls: add, remove, checkboxes for several items at once, moving with buttons or
by dragging, revert all changes and delete all ([`doc/guidelines/radio.md`](doc/guidelines/radio.md)).

## The list of RadioID.net

On the *Radio IDs…* page of every DMR radio, *From RadioID.net…* makes the list of all radio IDs from the one of
[RadioID.net](https://radioid.net):

1. Download `user.csv` with the link in the dialog. The page cannot do it by itself, because RadioID.net does not let
   other sites read its files.
2. Open the file in the dialog. It stays in the browser.
3. Choose all the records or only some countries and, where the radio has two kinds of list, all the fields or only the
   callsigns. The dialog tells how many IDs there are and whether the radio holds them.

The list can then be changed, exported as CSV and, where the page can write to the radio, written. The data belongs to
RadioID.net: use it for your own radios, as its [rules](https://radioid.net/api_use_policy) say.

## Yaesu FTM-100D

**What can be edited**

- Every slot of both sides: A-1…A-500, B-1…B-500 and the PMS limits LP1/UP1…LP9/UP9.
- With a full image, the settings: digital and APRS callsigns, APRS SSID and symbols,
  SmartBeaconing profiles, and about 60 Setup-menu settings. The active bands, VFOs, manual
  position and WIRES-X frequency are shown but not edited.

**With the SD card**

1. On the radio, write a backup: Setup menu *11 SD → 1 BACKUP → Write to SD*, ALL or MEMORY.
2. Open `CLNFTM100D.dat` (full) or `MEMFTM100D.dat` (memory only) from the card's
   `FTM100D/BACKUP/…` folder, edit it, and use *Save .dat*.
3. Keep a copy of the original, copy the saved file back to the same folder, and restore it on the
   radio with *Read from SD*.

**With the cable**

Use *Radio → Read…* and *Radio → Write…*; the dialog guides you through the cable, the port and the
radio's menu. Any full image can be written: one read from the radio, or a `CLN…` backup.

An image read through the cable cannot be saved as `.dat`: the radio does not send its adjustment
data, so the image is not a complete SD-card backup. Writing leaves that data as it is in the radio.

## Yaesu FT-70D

**What can be edited**

- The 900 memories, the 50 PMS pairs, the 99 skip-search memories and the 12 home channels, with
  the digital mode of each (analog, DN, VW, AMS). All but the home channels can be moved and removed; the banks and
  the priority channel follow a memory that is moved.
- Names, also of banks, and the opening message have up to 6 characters, all the radio shows; a
  longer one already stored is kept until it is changed.
- The digital callsign, the opening message, the password, the 10 DTMF memories, the names of the 24
  banks and about 45 Setup-menu settings. The channels of each bank are not edited.

**With the cable**

The radio has its own USB port, which the computer sees only while the radio is on.

1. Turn the radio on and remove the battery while it is still on. Hold **AMS** and restore power (the
   battery, or an external power supply): **ADMS** appears. Turning the radio on with its power button
   while holding **AMS** shows **ADMS** too, but the transfer fails. The radio sends its data only
   once: to read again, remove the power and repeat this step.
2. Choose the port in the dialog. **On a Mac, read with Firefox**: Chrome, Edge and Opera lose part of
   what this radio sends, and the page then refuses the incomplete memory.
3. To read, press *Start reading*, then **BAND** on the radio. To write, press **MODE** on the radio
   first (**-WAIT-** appears), then *Start writing*. A transfer takes about 20 seconds.

**Files**

- *Save .img*: the radio's own format, which CHIRP also opens.
- *Save .ft70d*: a document holding the same memory, with the comments of the file opened, if any.
- Bare 65,216-byte memory buffers can be opened too.

**One file, several radios**

A file can be written to several radios of the same version, changing only the callsign in between.
Before the memory, the radio is sent an identification of its version. When the file has none, the
page uses the one of the last radio it read, so read a radio once first. When the two differ, the
page warns, but it cannot check the radio that is about to receive.

**Still to be checked on a radio:** a few squelch types, the beep level and two ON/OFF settings. The
names and order of the values follow the open-source CHIRP driver.

## Radioddity GD-88

This radio is in **beta**: it is not stable yet. Keep a copy of the memory read from the radio.

**What can be edited:**

- *Radio info*: name and DMR ID of the radio; model, firmware and serial number are shown.
- *Settings*: radio, buttons, APRS, DMR, other and menu settings.
- *Contacts*: up to 2,000, with name, DMR ID and type. Channels and RX groups follow a contact that is moved, and
  lose one that is removed.
- *RX groups & lists*: RX groups and scan lists, with their members. Channels follow a list that is moved.
- *Zones & channels*: zones, and the channels of each. Scan lists, GPS and APRS keep referring to the same channels. A zone has at least one channel, and
  the radio holds 4,000; its specifications give 16 zones of 250 channels, and the page warns past them.

**Not there yet:** moving a channel to another zone, and
the encryption keys. A few settings are left out because how the radio stores them is not certain:
the tone of the analog APRS, the two roaming prompts and the "scan running" menu entry.

**Still to be checked on a radio:** the settings and the scan lists. The least certain settings are
marked in the page.

**With the cable**

Turn the radio on, leave it on a channel, and use *Radio → Read…* or *Radio → Write…*. After a transfer stopped
in the middle, the radio may not answer the next request: wait a few seconds and try again.

Writing replaces the whole memory with the one in the page, so read the radio first and save its `.bin` file, to
be able to go back. After writing, the radio restarts by itself: wait about
30 seconds before reading it again. Writing the memory and reading it back was checked on a real radio, with a contact
renamed, and with 100 contacts added and then removed, which moves the zones and channels in the memory.
**Still to be checked on a radio:** writing zones, channels and lists added, removed or moved.

**The list of all radio IDs**

The radio looks a DMR ID up in this list to show who is talking. It keeps the list apart from its other memory,
so it has a page of its own, opened with *Radio IDs…*: read it from the radio, search it, keep only some
countries, add, change or remove entries, export and import it as CSV, [make it from the one of
RadioID.net](#the-list-of-radioidnet), and write it back.

- The radio holds 300,000 IDs, or 500,000 with the firmware of February 2025 or later.
- The list is full (callsign, name, city, state and country, 128 bytes for each ID) or simple (callsign only, 16
  bytes). Reading tells which one the radio has; choose the one to write.
- Reading stops where the list ends. It takes about half an hour for every 100,000 IDs of a full list, or four minutes
  of a simple one. Writing, which replaces the whole list, takes about 20 minutes, or two and a half. The radio's checksum comes only after its whole
  space, so it is not checked: the page checks that the IDs are in order.
- Writing full lists of 13,000 IDs and reading them back was checked on a real radio, also with a list that fills its
  last page. **Still to be checked on a radio:** simple lists, and longer ones.

**The startup image**

The picture shown when the radio is turned on has a page of its own too, opened with *Startup image…*. Read it from
the radio; export it as PNG to keep a copy; import another picture, which is made to fit; and write it. The new
picture has the size of the one in the radio (160 x 48 pixels on the one checked), because other data follows it in the
memory.

Writing it needs the radio in update mode, the one used to update its firmware: turn it off, hold P2 (the upper side
key) while turning it on, and check that the screen shows *IAP_A*. Turn the radio off and on afterwards. In its normal
mode the radio stops after the first page. Checked on a real radio with loader V1.08BZSR.

**Files**

*Save .bin*: the radio's memory as it sends it. A `.bin` file made by another program may
lack a part of it, so keep one read from the radio as your copy.

## AnyTone AT-D878UVII Plus

Writing was checked on a real radio **with small changes only**, a setting and the name of a channel: read the radio
and save its `.bin` file first. The list of all radio IDs and the pictures can only be read.

**What can be edited**

- The 4,000 channels: name, frequencies, analog or digital, power, bandwidth, CTCSS and DCS, squelch, talk group,
  receive group, radio ID, color code, time slot, scan list, and when to transmit.
- The 250 zones, 250 scan lists and 250 receive groups, with their members.
- The 10,000 talk groups and the 250 radio IDs.
- About 300 settings: startup, display, sound and melodies, buttons, DMR, GPS, Bluetooth, repeaters, signalling, alarm,
  and both kinds of APRS, with its frequencies, texts and 8 fixed positions.
- The two lines of the startup text, the startup password, and the 100 quick messages.
- The 250 roaming channels, the 64 roaming zones, the 32 positions that choose one, and the 250 shifts of the repeaters.
- The encryption keys: 32 basic, 255 AES and 255 ARC4, and the ones each channel uses.
- The 18 hot keys, the 32 status messages, the 32 APRS filters, and the 100 FM radio stations.
- DTMF, 2-tone and 5-tone codes, and the 128 analog contacts.

The list of channels shows the ones that hold something and the next free place: switch it on to add a channel. A
channel in a zone, in a scan list, or used by the digital APRS or an alarm cannot be switched off.

**Order and removal**

All these items can be added, removed and put in another order, one or several at a time. What refers to a moved item
follows it, the two VFOs included. What refers to a removed one takes the first one left (radio ID, talk group, zone of
a setting) or none; a channel whose encryption key is removed transmits without encryption, and the page says so
before removing. One zone, one talk group and one radio ID always stay.

The AES and ARC4 keys cannot be moved, because the other radios find a key by its number. The hot keys, the analog quick
calls and the 5-tone codes of this radio are fixed places: they are only changed and put back.

Not shown: the date format, because the descriptions of this radio do not agree on where it is stored. The frequency
correction and the tone of a 2-tone decoder are kept as read.

Newer firmware has a color code of its own for transmitting: it is in the dialog of a channel when the memory has it. A
memory from an older firmware, saved as `.rdt` or written to a radio that has it, takes the color code it receives.

**With the cable**

1. Connect the radio's USB cable, turn the radio on, and leave it on a channel.
2. Use *Radio → Read…* and choose the port. Only what is in use is read, so it takes a few seconds; the radio then
   restarts by itself.

3. Use *Radio → Write…* to write. The page first reads the radio, then writes only the parts of the memory (128 KB
   each) with something different, whole, and the radio restarts. Read it again to check.

A radio keeps its old memory until the end of a writing: when one stops before, the page does not close the session,
so turning the radio off and on should bring the old memory back. A memory without channels, talk groups or radio IDs,
with a zone without channels, or from a file saved before the page kept the two VFOs, is not written. Some firmware may
not let the encryption keys be read: check that the page shows them before writing, or they would be lost.

The AT-D878UV, the first model, is recognised and refused.

**The pictures**

*Pictures…* opens a page of its own for the startup image and the two standby backgrounds, of 160 × 128 pixels: read one
from the radio, or import a picture to fit it to that size, and export it as PNG. Writing it to the radio is not
available yet.

**The list of all radio IDs**

The radio looks a DMR ID up in this list, of up to 500,000, to show who is talking. It is large, so it has a page of
its own, opened with *Radio IDs…*: read it from the radio, search it, keep only some countries, add, change or remove
entries, export and import it as CSV, and [make it from the one of RadioID.net](#the-list-of-radioidnet). Only the entries in use are read, about a minute and a half for
270,000. When the list was loaded from a file with first and last name in two columns, the radio has every other text
one place off: the page puts them back.

**Files**

*Save .bin*: a format of this page, with only the parts of the memory that can be edited. It is not a full backup of
the radio, and a channel switched off on the radio is not in it. **It holds the encryption keys and the startup password,
readable by anyone who opens it: keep it private.**

*Save .rdt*: a file for version 4.00 of the radio's own program, with everything above, the keys and the password
included. The files of that version can be opened too; the ones of other versions are refused: open them with version
4.00 and save them again. The list of digital contacts is not read, and is not in a file saved here. Checked on a
real radio: a memory of 869 channels and 42 zones, read here with firmware 3.03, saved as `.rdt` and written by the
original program to the same radio with firmware 4.00, came back the same, except for two characters of a name that are
not in ASCII.

**Checked on a real radio:** reading, the list of all radio IDs, and the place and meaning of channels, zones,
talk groups and radio IDs. **Still to be checked on a radio:** larger and interrupted
writings, scan lists and receive groups, the meaning of the choices of *Transmit when*, the quick messages, and the settings: the page shows a value that makes sense for each one
of a real radio, but they were not compared one by one with its menu. The ones marked *not certain* need it most.
The encryption keys, the pictures and the signalling codes come from descriptions of the memory only: the radio used for
the checks had none.

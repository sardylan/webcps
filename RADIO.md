# Supported radios

| Brand | Radio | Kind | Cable | Files | Page |
|-------|-------|------|-------|-------|------|
| Yaesu | [FTM-100D](#yaesu-ftm-100d) | mobile, dual band, C4FM | read and write | `.dat` (SD-card backup) | `/yaesu/ftm100d` |
| Yaesu | [FT-70D](#yaesu-ft-70d) | handheld, dual band, C4FM | read and write | `.img`, `.ft70d` | `/yaesu/ft70d` |
| Radioddity | [GD-88](#radioddity-gd-88) | handheld, dual band, DMR | read only | `.bin` | `/radioddity/gd88` |

The transfers of the Yaesu radios were checked on a real radio, reading and writing. The cable needs
Chrome, Edge, Opera or Firefox on a computer; files work in any modern browser.

Only the fields whose meaning is known are edited; every other byte is kept as read. A channel
switched off keeps its data and comes back unchanged when switched on again.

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
  the digital mode of each (analog, DN, VW, AMS).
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

**What can be edited:**

- *Radio info*: name and DMR ID of the radio; model, firmware and serial number are shown.
- *Settings*: radio, buttons, APRS, DMR, other and menu settings.
- *Radio IDs*: the list of all DMR users, which the radio looks up to show who is talking. Open the CSV file
  of [radioid.net](https://radioid.net), search it, keep only some countries, add, change or remove entries,
  and save it as CSV. The radio keeps it apart from its other memory, so it is not in the `.bin` file, and the
  page does not write it to the radio yet. The radio holds 300,000 IDs, or 500,000 with the firmware of
  February 2025 or later.
- *Contacts*: name, DMR ID and type of the existing ones.
- *RX groups & lists*: name and members of RX groups and scan lists, and new ones.
- *Zones & channels*: zones and channels can be added, removed, renamed and moved, by dragging them or with
  buttons. Scan lists, GPS and APRS keep referring to the same channels. A zone has at least one channel, and
  the radio holds 4,000; its specifications give 16 zones of 250 channels, and the page warns past them.

**Not there yet:** adding or removing contacts, removing lists, moving a channel to another zone, and
the encryption keys. A few settings are left out because how the radio stores them is not certain:
the tone of the analog APRS, the two roaming prompts and the "scan running" menu entry.

**Still to be checked on a radio:** the settings and the scan lists. The least certain settings are
marked in the page.

**With the cable**

Turn the radio on, leave it on a channel, and use *Radio → Read…*. The same requests were checked on a
real radio with a script. The page does not write to the radio yet.

**Files**

*Save .bin*: the radio's memory as it sends it. A `.bin` file made by another program may
lack a part of it, so keep one read from the radio as your copy.

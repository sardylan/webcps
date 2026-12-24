// Test helper: samples in tests/fixtures: the three SD-card backups, and an image read from the
// radio over the cable with the bytes received (radio-raw.bin). Personal data was removed: the
// position is made up, and the log of the stations heard (from 0x7800) is blank.
import { readFileSync } from 'node:fs'

export type Fixture = 'CLNFTM100D.dat' | 'MEMFTM100D.dat' | 'SYSFTM100D.dat' | 'radio-read.dat' | 'radio-raw.bin'

export const fixture = (name: Fixture): Uint8Array =>
  new Uint8Array(readFileSync(new URL(`../../tests/fixtures/${name}`, import.meta.url)))

// A made-up GD-88 image, with no real radio's data: 3 contacts and 2 zones, of 2 and 1 channels.

import { CONTACTS, numberBytes, PAGE_SIZE, RECORD_LENGTH } from './image'
import { encodeName } from './name'

const ZONES = 0x1b800

export const sampleBytes = (): Uint8Array => {
  const bytes = new Uint8Array(56 * PAGE_SIZE)
  const text = (offset: number, value: string): void => bytes.set(new TextEncoder().encode(value), offset)
  text(0x20, 'GD-88')
  text(0x30, 'EOPSAB.000')
  text(0x80, 'N0CALL')
  bytes.set([2, 0, 3, 0, 3, 0], 0x138f)
  ;[
    { type: 4, name: 'Local', dmrId: 9 },
    { type: 5, name: 'N0CALL', dmrId: 1234567 },
    { type: 6, name: 'All', dmrId: 0xffffff },
  ].forEach(({ type, name, dmrId }, i) => {
    bytes.set([i + 1, 0, type, ...encodeName(name), ...numberBytes(dmrId, 3)], CONTACTS + i * 16)
  })
  bytes.set([1, 0, 0, ...encodeName('Home'), 3, 0, 2, 0], ZONES)
  bytes.set([2, 0, 0, ...encodeName('Away'), 5, 0, 1, 0], ZONES + RECORD_LENGTH)
  text(0xe6bf + 210, 'Group two')
  text(0x13cf, 'Scan one')
  const channels = [
    // Analog, 12.5 kHz, high power, 88.5 Hz both ways; alarm bit, relay and APRS channel set, not edited here.
    [1, 0, ...encodeName('Analog'), ...numberBytes(145_600_000, 4), ...numberBytes(145_000_000, 4), 0x28, 0x01, 0, 0, 0, 0xc0, 0x05, 9, 9, 0x15, 0, 0x90],
    // Digital, slot 2, color code 1, contact 1, RX group 2, encryption key 3.
    [2, 0, ...encodeName('Digital'), ...numberBytes(430_100_000, 4), ...numberBytes(435_100_000, 4), 0x61, 0x01, 3, 2, 0, 0, 0, 0, 0, 0x17, 1, 0],
    [1, 0, ...encodeName('Full name!'), ...numberBytes(433_000_000, 4), ...numberBytes(433_000_000, 4), 0x40, 0x01, 0, 0, 0, 0, 0, 0, 0, 0x10, 2, 0],
  ]
  channels.forEach((record, i) => bytes.set(record, ZONES + (2 + i) * RECORD_LENGTH))
  return bytes
}

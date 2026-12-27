// A made-up memory, with no real radio's data: 3 channels, 2 zones, a scan list, a receive group, 3 talk groups
// a radio ID, 2 quick messages, 2 roaming channels in a roaming zone, the
// VFOs, the settings, and a few records of the small tables. Written byte by byte, so that the tests do not trust the code they
// check.

import { FILE_LENGTH, HEADER_LENGTH, offsetOf } from './image'

const ascii = (text: string): Uint8Array => new TextEncoder().encode(text)

/** What a radio of this model answers when asked for its identification. */
export const IDENTITY = Uint8Array.of(...ascii('ID878UV2'), 0, ...ascii('V101'), 0, 0, 6)

export const sampleBytes = (): Uint8Array => {
  const bytes = new Uint8Array(FILE_LENGTH).fill(0xff, HEADER_LENGTH)
  bytes.set(ascii('WebCPS D878UVII3'))
  bytes.set(IDENTITY, 16)
  const put = (address: number, ...parts: (string | number[])[]): void => {
    let offset = offsetOf(address)
    for (const part of parts) {
      bytes.set(typeof part === 'string' ? ascii(part) : part, offset)
      offset += part.length
    }
  }
  const zeros = (address: number, length: number): void => void bytes.fill(0, offsetOf(address), offsetOf(address) + length)
  const channel = (index: number, name: string, head: number[], tail: number[]): void => {
    const record = 0x800000 + Math.floor(index / 128) * 0x40000 + (index % 128) * 64
    zeros(record, 64)
    zeros(record + 0x2000, 64)
    put(record, head)
    put(record + 0x18, tail)
    put(record + 0x23, name)
  }

  // The two VFOs, on side A with radio ID 1, talk group 2 and scan list 1.
  for (const vfo of [0xfc0800, 0xfc0840]) {
    zeros(vfo, 0x40)
    zeros(vfo + 0x2000, 0x40)
    put(vfo, [0x14, 0x55, 0, 0])
    put(vfo + 0x1b, [0xff, 0xff])
  }
  put(0xfc0814, [1])
  put(0xfc081b, [0])
  // Small tables: nothing in most of them; keys and codes here are made up.
  for (const [address, length] of [[0x2480200, 0x30], [0x24c0c80, 0x10], [0x24c0d00, 0x400], [0x24c1280, 0x20], [0x24c2000, 0x400], [0x24c2600, 0x10], [0x24c4000, 0x4000], [0x24c8000, 0x20]] as const) {
    zeros(address, length)
  }
  for (const [address, length] of [[0x2501800, 0x100], [0x2504000, 0x400], [0x25c0000, 0xb30], [0x25c0c00, 0xff0], [0x25c1c00, 0x20]] as const) zeros(address, length)
  // FM stations 1, in the scan, and 3: 93.8 and 105 MHz.
  put(0x2480000, [0, 0x93, 0x80, 0], [0xff, 0xff, 0xff, 0xff], [0x01, 0x05, 0, 0])
  put(0x2480200, [0, 0x88, 0, 0])
  put(0x2480210, [0b101])
  put(0x2480220, [0b1])
  // AES key 2, of 32 digits, and ARC4 key 1.
  put(0x24c8000, [0b10])
  put(0x24c4040, [2], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16], new Array<number>(16).fill(0), [0, 32])
  put(0x25c1c00, [0b1])
  put(0x25c0c00, [1, 0xab, 0xcd, 0xef, 0x01, 0x23])
  // Basic key 2.
  put(0x24c1702, [0x00, 0x02])
  put(0x24c1838, [0x12, 0x34])
  put(0x24c2000, [0x60, 0xea, 0, 0], [0x20, 0xa1, 0x07, 0])
  // Hot key 1 opens a menu entry; hot key 2 calls talk group 3.
  for (let i = 0; i < 18; i++) put(0x25c0500 + i * 0x30, [1, 1, 0, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff])
  put(0x25c0530, [0, 0, 1, 0, 2, 0, 0, 0])
  put(0x25c0000, [0, 0xff, 0, 0xff, 0, 0xff, 0, 0xff])
  // Analog contact 5: number 123.
  put(0x2900000, [4])
  put(0x2900104, [0])
  zeros(0x2940060, 24)
  put(0x2940060, [0x12, 0x30, 0, 0, 0, 0, 0, 3], 'Contact')
  put(0x2500500, [1, 10, 14, 15])

  zeros(0x24c1300, 0x400)
  zeros(0x25c0b10, 32)
  zeros(0x2500100, 0x400)
  put(0x24c1300, [0b11])
  put(0x24c1320, [0b1])
  put(0x24c1340, [0b1])
  put(0x25c0b10, [0b1])
  put(0x2640000, [0b11111000])
  put(0x24c1500, [0b11])
  put(0x24c1500 + 25, [0b1])

  // 145.600 MHz − 0.6, 25 kHz, high power, 88.5 Hz sent; optional signalling 2-tone (byte 0x1a), not edited here.
  channel(0, 'Analog', [0x14, 0x56, 0, 0, 0, 0x06, 0, 0, 0x98, 0x04, 9, 0, 0, 0, 0, 0, 0xcf, 0x09], [0, 0x10, 0x21, 0, 0xff])
  // 430.100 MHz + 5, turbo, talk group 2, slot 2, color code 1, receive group 1; SMS confirmation (byte 0x21) not edited.
  channel(1, 'Digital', [0x43, 0x01, 0, 0, 0, 0x50, 0, 0, 0x4d, 0, 0, 0, 0, 0, 0, 0, 0xcf, 0x09, 0, 0, 1, 0, 0, 0], [0, 0, 1, 0xff, 0, 0, 0, 0, 1, 0x03])
  // In the second bank: 433.000 MHz, simplex, with an offset left there and DCS 023 inverted received.
  channel(200, 'Far', [0x43, 0x30, 0, 0, 0, 0x50, 0, 0, 0x00, 0x02, 0, 0, 0, 0, 0x13, 0x02, 0xcf, 0x09], [0, 0x10, 0, 0xff, 0xff])

  zeros(0x2540000, 64)
  put(0x2540000, 'Home')
  put(0x2540020, 'Away')
  put(0x1000000, [0, 0, 1, 0, 200, 0])
  put(0x1000200, [1, 0])
  // Zone 1 has its third channel selected on side B.
  put(0x2500300, [2, 0])

  put(0x1080000, [0, 1, 0, 0, 2, 0, 15, 0, 25, 0, 29, 0, 29, 0, 2], [...ascii('Scan one'), ...new Array<number>(9).fill(0)], [0, 0, 1, 0])

  zeros(0x1080084, 12)

  zeros(0x2580000, 32)
  put(0x2580000, [0x01, 0x23, 0x45, 0x67, 0], 'N0CALL')

  ;[
    { type: 1, name: 'Local', id: [0, 0, 0, 0x09] },
    { type: 1, name: 'Region', id: [0, 0, 0x22, 0x20] },
    { type: 0, name: 'N0CALL', id: [0, 0, 0x01, 0x00] },
  ].forEach(({ type, name, id }, i) => {
    zeros(0x2680000 + i * 100, 100)
    put(0x2680000 + i * 100, [type], name)
    put(0x2680000 + i * 100 + 0x23, id)
  })
  put(0x2600000, [0, 0, 0, 0, 1, 0, 0, 0, 2, 0, 0, 0, 2, 0, 0, 0])
  // Sorted by ID: 9, 100 and 2220, in BCD and moved by one bit.
  put(0x4800000, [0x13, 0, 0, 0, 0, 0, 0, 0], [0, 0x02, 0, 0, 2, 0, 0, 0], [0x41, 0x44, 0, 0, 1, 0, 0, 0])

  put(0x2980000, [1, 0, 0, 0])
  zeros(0x2980100, 32)
  put(0x2980100, 'Group one')

  // Quick messages 1 and 9, the second one in the second bank, and their chain.
  put(0x1640800, [0])
  put(0x1640808, [0])
  zeros(0x1640000, 32)
  put(0x1640002, [8, 0])
  put(0x1640012, [0xff, 8])
  zeros(0x2140000, 0x100)
  put(0x2140000, 'On my way')
  zeros(0x2180000, 0x100)
  put(0x2180000, 'QRX')

  // Roaming: 430.100 MHz + 5, color code 1, slot 2; and 430.200 MHz + 5, any color code and slot.
  zeros(0x1042000, 0x20)
  put(0x1042000, [0b11])
  zeros(0x1042080, 0x10)
  put(0x1042080, [0b1])
  zeros(0x1040000, 64)
  put(0x1040000, [0x43, 0x01, 0, 0, 0x43, 0x51, 0, 0, 1, 1], 'Relay one')
  put(0x1040020, [0x43, 0x02, 0, 0, 0x43, 0x52, 0, 0, 16, 2], 'Relay two')
  put(0x1043000, [1, 0])
  zeros(0x1043040, 0x40)
  put(0x1043040, 'Island')

  // Settings: mostly 0. Startup in zone 2 on side A, third channel of zone 1 on side B; no priority zones.
  zeros(0x2500000, 0x100)
  put(0x250001f, [1, 0])
  put(0x250006f, [0xff, 0xff])
  put(0x25000be, [0b11101011])
  put(0x25000d8, [1, 0, 0, 2])
  // No offset of the repeaters, but the second one on side B, UHF.
  put(0x2500068, [0xff, 0xff])
  zeros(0x2500600, 0x30)
  put(0x2500600, 'WebCPS')
  zeros(0x2501280, 0x30)
  zeros(0x2501400, 0x80)
  put(0x2501422, [1, 0xff])
  zeros(0x2501000, 0x240)
  // 144.800 MHz; 39 degrees 30.75 minutes north, 9 degrees 6.5 minutes west; no other positions.
  put(0x2501001, [0x14, 0x48, 0, 0])
  put(0x250100e, [39, 30, 75, 0, 9, 6, 50, 1])
  put(0x2501016, 'APAT81')
  put(0x250101d, 'N0CALL', [7])
  put(0x2501039, '/[')
  put(0x25010cd, new Array<number>(56).fill(0xff))
  for (let i = 0; i < 8; i++) put(0x2501040 + i * 2, [0xa2, 0x0f])
  return bytes
}

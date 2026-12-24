// A byte stream to a radio, shared by the cable protocols of every radio: the serial port in the
// page (port.ts), or a simulated radio in the tests.

/** Why a link operation stopped. */
export class LinkError extends Error {
  readonly kind: 'timeout' | 'closed'

  constructor(kind: 'timeout' | 'closed') {
    super(kind)
    this.kind = kind
  }
}

/** A byte stream to the radio: the serial port, or a simulated radio in the tests. */
export interface Link {
  /** Resolves with exactly `count` bytes, or throws a LinkError. */
  read(count: number, timeoutMs: number): Promise<Uint8Array>
  write(bytes: Uint8Array): Promise<void>
}

/** 8-bit sum of the first `end` bytes. */
export const checksum = (bytes: Uint8Array, end: number = bytes.length): number => {
  let sum = 0
  for (let i = 0; i < end; i++) {
    sum += bytes[i] ?? 0
  }
  return sum & 0xff
}

export const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

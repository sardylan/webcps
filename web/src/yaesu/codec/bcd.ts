// Two decimal digits in a byte, as Yaesu's radios store frequencies.

export const toBcd = (value: number): number => (Math.floor(value / 10) << 4) | value % 10

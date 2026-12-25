// How a channel transmits: on the frequency it receives, shifted from it, or on one of its own.

export type Duplex = 'simplex' | 'minus' | 'plus' | 'split'

export const DUPLEX_LABELS: Record<Duplex, string> = {
  simplex: 'Simplex',
  minus: '− shift',
  plus: '+ shift',
  split: 'Split (separate TX)',
}

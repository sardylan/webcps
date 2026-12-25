// How a channel transmits: on the frequency it receives, shifted from it, or on one of its own.

export type Duplex = 'simplex' | 'minus' | 'plus' | 'split'

/** The keys of their names. */
export const DUPLEX_LABELS: Record<Duplex, string> = {
  simplex: 'duplex.simplex',
  minus: 'duplex.minus',
  plus: 'duplex.plus',
  split: 'duplex.split',
}

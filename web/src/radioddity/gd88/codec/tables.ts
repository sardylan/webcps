// The GD-88's own tone tables: the standard ones and a few more, in order. Channels store the index.

import { CTCSS_TONES_HZ, DCS_CODES } from '../../../codec/tones'

export const TONES_HZ: readonly number[] = [62.5, ...CTCSS_TONES_HZ]
export const DCS: readonly string[] = [...DCS_CODES, '017', '050', '645', '646'].sort()

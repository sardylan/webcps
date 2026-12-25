// The radio's Setup-menu settings, each described once: where it is, how its
// value is stored, and the values it may take. The option names follow the order of the
// manual's menus, which is how they are stored
// ("direct byte" = index in the menu).

import { bits, hex, indexed, ON_OFF, setting as menuSetting, shifted, type MenuSetting, type MenuValues, type Place } from '../../../codec/menu'
import { message } from '../../../codec/result'

export { isAllowed, valueLabel, type MenuOption, type MenuSetting, type MenuValues } from '../../../codec/menu'

/** A setting whose names are in the locales/ files, by its id and its group. */
const setting = (id: string, group: string, place: Place, values: MenuValues, note?: string): MenuSetting =>
  menuSetting(id, `yaesu/ftm100d:group.${group}`, `yaesu/ftm100d:menu.${id}`, place, values, note)

/** Settings of side A at `a` and side B 16 bytes later. */
const perSide = (
  id: string,
  group: string,
  a: number,
  shift: number,
  width: number,
  values: MenuValues,
): MenuSetting[] => [
  setting(`${id}A`, group, bits(a, shift, width), values),
  setting(`${id}B`, group, bits(a + 0x10, shift, width), values),
]

/** Config_TimeZone: bit 7 = west of UTC, bits 6-0 = half hours; UTC −14:00 … +14:00. */
const TIME_ZONES: MenuValues = {
  kind: 'options',
  options: Array.from({ length: 57 }, (_, i) => {
    const half = i - 28
    const text = `${Math.floor(Math.abs(half) / 2)}:${Math.abs(half) % 2 ? '30' : '00'}`
    return { code: half < 0 ? 0x80 | -half : half, label: `UTC ${half < 0 ? '−' : '+'}${text}` }
  }),
}

/**
 * Config_GpsLog: bit 7 set = on, with bits 6-0 = option index − 1; bit 7 clear = OFF, and the
 * interval stays in bits 6-0 (the sample holds 0x03 while OFF): turning it off keeps them.
 */
const GPS_LOG: Place = {
  where: hex(0x0b4),
  read: (bytes) => (((bytes[0x0b4] ?? 0) & 0x80) === 0 ? 0 : ((bytes[0x0b4] ?? 0) & 0x7f) + 1),
  write: (bytes, value) => {
    bytes[0x0b4] = value === 0 ? (bytes[0x0b4] ?? 0) & 0x7f : 0x80 | ((value - 1) & 0x7f)
  },
}

/** Config_Beep: bit 3 of 0x0EB (A) and bit 4 of 0x0FA (B): OFF = neither, LOW = A, HIGH = both. */
const BEEP: Place = {
  where: `${hex(0x0eb)} bit 3, ${hex(0x0fa)} bit 4`,
  read: (bytes) => (((bytes[0x0eb] ?? 0) >> 3) & 1) | ((((bytes[0x0fa] ?? 0) >> 4) & 1) << 1),
  write: (bytes, value) => {
    bits(0x0eb, 3, 1).write(bytes, value & 1)
    bits(0x0fa, 4, 1).write(bytes, value >> 1)
  },
}

const BELL = indexed(['OFF', ...[1, 3, 5, 8].map((count) => message('value.times', { count })), 'CONTINUOUS'])

export const MENU_SETTINGS: readonly MenuSetting[] = [
  setting('subDisplay', 'display', bits(0x0e8, 0, 2), indexed(['SUB BAND', 'TIME', 'VOLT'])),
  setting('lcdBrightness', 'display', bits(0x2c5), indexed(['MIN', '2', '3', '4', '5', '6', 'MAX'])),
  setting('lcdContrast', 'display', bits(0x2c9), indexed(['−3', '−2', '−1', '0', '+1', '+2', '+3'])),
  setting('gpsInformation', 'display', bits(0x0e8, 3, 1), indexed(['LOCATION', 'FREQUENCY'])),

  setting('micGain', 'txrx', bits(0x2c7), indexed(['MIN', 'LOW', 'NORMAL', 'HIGH', 'MAX'])),
  setting(
    'amsTxMode',
    'txrx',
    bits(0x0ee),
    indexed(['AUTO', 'TX MANUAL', 'TX FM FIXED', 'TX DN FIXED', 'TX VW FIXED']),
  ),
  setting(
    'digitalPopup',
    'txrx',
    bits(0x2df),
    indexed(['OFF', '2 s', '4 s', '6 s', '8 s', '10 s', '20 s', '30 s', '60 s', 'CONTINUE']),
  ),
  setting('locationService', 'txrx', bits(0x0eb, 7, 1), ON_OFF),
  setting(
    'standbyBeep',
    'txrx',
    bits(0x0e8, 4, 1),
    ON_OFF,
    'yaesu/ftm100d:note.standbyBeep',
  ),
  setting('dgIdRx', 'txrx', bits(0x2da), { kind: 'number', min: 0, max: 99, unit: '' }),
  setting('dgIdTx', 'txrx', bits(0x2db), { kind: 'number', min: 0, max: 99, unit: '' }),

  setting('autoDialer', 'signaling', bits(0x0f8, 2, 1), ON_OFF),
  ...[
    ['pagerRx1', 0x2ca],
    ['pagerRx2', 0x2cb],
    ['pagerTx1', 0x2cc],
    ['pagerTx2', 0x2cd],
  ].map(([id, offset]) =>
    // Stored as the code − 1: the sample holds 04 2E for the manual's defaults 05 and 47.
    setting(String(id), 'signaling', shifted(bits(Number(offset)), -1), {
      kind: 'number',
      min: 1,
      max: 50,
      unit: '',
    }),
  ),
  setting(
    'bellRingerA',
    'signaling',
    bits(0x28c),
    BELL,
  ),
  setting(
    'bellRingerB',
    'signaling',
    bits(0x29c),
    BELL,
  ),
  ...perSide('sqlExpansion', 'signaling', 0x0e3, 0, 1, ON_OFF),

  ...perSide('dualWatchStop', 'scan', 0x0e2, 1, 1, indexed(['AUTO', 'HOLD'])),
  ...perSide('scanDirection', 'scan', 0x0e4, 5, 1, indexed(['UP', 'DOWN'])),
  ...perSide('scanResume', 'scan', 0x0c9, 0, 8, indexed(['BUSY', 'HOLD', '1 s', '3 s', '5 s'])),

  setting('timeFormat', 'config', bits(0x0f9, 4, 1), indexed([message('yaesu/ftm100d:value.hours24'), message('yaesu/ftm100d:value.hours12')])),
  setting('timeZone', 'config', bits(0x0a8), TIME_ZONES),
  ...perSide('autoRepeaterShift', 'config', 0x0e4, 2, 1, ON_OFF),
  setting('beep', 'config', BEEP, {
    kind: 'options',
    options: [
      { code: 0, label: 'OFF' },
      { code: 1, label: 'LOW' },
      { code: 3, label: 'HIGH' },
    ],
  }),
  ...perSide('rxCoverage', 'config', 0x0e3, 5, 1, indexed(['NORMAL', 'WIDE'])),
  setting('unit', 'config', bits(0x0a1), indexed(['METRIC', 'INCH'])),
  setting(
    'tot',
    'config',
    bits(0x0aa),
    indexed(['OFF', '1 min', '2 min', '3 min', '5 min', '10 min', '20 min', '30 min']),
  ),
  setting('gpsDatum', 'config', bits(0x0af), {
    kind: 'options',
    options: [
      { code: 21, label: 'WGS-84' },
      { code: 179, label: 'TOKYO MEAN' },
    ],
  }),
  setting('gpsLog', 'config', GPS_LOG, indexed(['OFF', '1 s', '2 s', '5 s', '10 s', '30 s', '60 s'])),

  setting('comOutput', 'data', bits(0x548), indexed(['OFF', 'GPS OUT', 'PACKET', 'WAYPOINT'])),
  setting('dataSpeedAprs', 'data', bits(0x534, 6, 1), indexed(['1200 bps', '9600 bps'])),
  setting('dataSpeedData', 'data', bits(0x534, 5, 1), indexed(['1200 bps', '9600 bps'])),
  setting('dataSquelchTx', 'data', bits(0x535, 5, 1), ON_OFF),

  setting('aprsCompass', 'aprs', bits(0x542), indexed(['NORTH UP', 'HEADING UP'])),
  ...Array.from({ length: 7 }, (_, n) =>
    setting(`aprsFilter${n}`, 'aprs', bits(0x538, n, 1), ON_OFF),
  ),
  setting('aprsModem', 'aprs', bits(0x534, 0, 1), ON_OFF),
  setting('aprsMute', 'aprs', bits(0x534, 1, 1), ON_OFF),
  ...Array.from({ length: 8 }, (_, i) => setting(`aprsRinger${i}`, 'aprs', bits(0x539 + i), ON_OFF)),
  setting(
    'aprsTxDelay',
    'aprs',
    bits(0x547),
    indexed(['100 ms', '150 ms', '200 ms', '250 ms', '300 ms', '400 ms', '500 ms', '750 ms', '1000 ms']),
  ),
  // AprsCommon_Auto, bits 5-6 of 0x533: OFF = neither, ON = bit 6, SMART = bit 5.
  setting('beaconTx', 'aprs', bits(0x533, 5, 2), {
    kind: 'options',
    options: [
      { code: 0, label: 'OFF' },
      { code: 2, label: 'ON' },
      { code: 1, label: 'SMART' },
    ],
  }),
  setting(
    'beaconInterval',
    'aprs',
    bits(0x52e),
    indexed(['30 s', '1 min', '2 min', '3 min', '5 min', '10 min', '15 min', '20 min', '30 min', '60 min']),
  ),
  setting('beaconRateLimit', 'aprs', bits(0x52f), {
    kind: 'number',
    min: 5,
    max: 180,
    unit: 's',
  }),
  setting('beaconLowSpeed', 'aprs', bits(0x530), {
    kind: 'number',
    min: 1,
    max: 99,
    unit: '',
  }),
  setting('digiPath', 'aprs', bits(0x52d), indexed(['OFF', 'WIDE1-1', 'WIDE1-1, WIDE2-1'])),
  setting('positionSet', 'aprs', bits(0x541), indexed(['GPS', 'MANUAL'])),
  setting('smartBeaconing', 'aprs', bits(0x54a), indexed(['OFF', 'TYPE 1', 'TYPE 2', 'TYPE 3'])),
]

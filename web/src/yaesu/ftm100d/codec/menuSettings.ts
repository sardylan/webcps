// The radio's Setup-menu settings, each described once: where it is, how its
// value is stored, and the values it may take. The option names follow the order of the
// manual's menus, which is how they are stored
// ("direct byte" = index in the menu).

import { bits, hex, indexed, ON_OFF, setting, shifted, type MenuSetting, type MenuValues, type Place } from '../../../codec/menu'

export { isAllowed, valueLabel, type MenuOption, type MenuSetting, type MenuValues } from '../../../codec/menu'

/** Settings of side A at `a` and side B 16 bytes later. */
const perSide = (
  id: string,
  group: string,
  label: string,
  a: number,
  shift: number,
  width: number,
  values: MenuValues,
): MenuSetting[] => [
  setting(`${id}A`, group, `${label}, side A`, bits(a, shift, width), values),
  setting(`${id}B`, group, `${label}, side B`, bits(a + 0x10, shift, width), values),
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

export const MENU_SETTINGS: readonly MenuSetting[] = [
  setting('subDisplay', '1 DISPLAY', '1-1 Sub display', bits(0x0e8, 0, 2), indexed(['SUB BAND', 'TIME', 'VOLT'])),
  setting('lcdBrightness', '1 DISPLAY', '1-2 LCD brightness', bits(0x2c5), indexed(['MIN', '2', '3', '4', '5', '6', 'MAX'])),
  setting('lcdContrast', '1 DISPLAY', '1-3 LCD contrast', bits(0x2c9), indexed(['−3', '−2', '−1', '0', '+1', '+2', '+3'])),
  setting('gpsInformation', '1 DISPLAY', '1-4 GPS information', bits(0x0e8, 3, 1), indexed(['LOCATION', 'FREQUENCY'])),

  setting('micGain', '2 TX/RX', '2-2 MIC gain', bits(0x2c7), indexed(['MIN', 'LOW', 'NORMAL', 'HIGH', 'MAX'])),
  setting(
    'amsTxMode',
    '2 TX/RX',
    '2-3 AMS TX mode',
    bits(0x0ee),
    indexed(['AUTO', 'TX MANUAL', 'TX FM FIXED', 'TX DN FIXED', 'TX VW FIXED']),
  ),
  setting(
    'digitalPopup',
    '2 TX/RX',
    '2-4 Digital popup time',
    bits(0x2df),
    indexed(['OFF', '2 s', '4 s', '6 s', '8 s', '10 s', '20 s', '30 s', '60 s', 'CONTINUE']),
  ),
  setting('locationService', '2 TX/RX', '2-5 Location service', bits(0x0eb, 7, 1), ON_OFF),
  setting(
    'standbyBeep',
    '2 TX/RX',
    '2-6 Standby beep',
    bits(0x0e8, 4, 1),
    ON_OFF,
    "OFF and ON may be swapped: the radio's factory copy stores OFF, while the manual's default is ON",
  ),
  setting('dgIdRx', '2 TX/RX', 'Digital DG-ID, RX', bits(0x2da), { kind: 'number', min: 0, max: 99, unit: '' }),
  setting('dgIdTx', '2 TX/RX', 'Digital DG-ID, TX', bits(0x2db), { kind: 'number', min: 0, max: 99, unit: '' }),

  setting('autoDialer', '4 SIGNALING', '4-3 Auto dialer', bits(0x0f8, 2, 1), ON_OFF),
  ...[
    ['pagerRx1', 'RX code 1', 0x2ca],
    ['pagerRx2', 'RX code 2', 0x2cb],
    ['pagerTx1', 'TX code 1', 0x2cc],
    ['pagerTx2', 'TX code 2', 0x2cd],
  ].map(([id, name, offset]) =>
    // Stored as the code − 1: the sample holds 04 2E for the manual's defaults 05 and 47.
    setting(String(id), '4 SIGNALING', `4-6 Pager ${String(name)}`, shifted(bits(Number(offset)), -1), {
      kind: 'number',
      min: 1,
      max: 50,
      unit: '',
    }),
  ),
  setting(
    'bellRingerA',
    '4 SIGNALING',
    '4-8 Bell ringer, side A',
    bits(0x28c),
    indexed(['OFF', '1 time', '3 times', '5 times', '8 times', 'CONTINUOUS']),
  ),
  setting(
    'bellRingerB',
    '4 SIGNALING',
    '4-8 Bell ringer, side B',
    bits(0x29c),
    indexed(['OFF', '1 time', '3 times', '5 times', '8 times', 'CONTINUOUS']),
  ),
  ...perSide('sqlExpansion', '4 SIGNALING', '4-9 SQL expansion', 0x0e3, 0, 1, ON_OFF),

  ...perSide('dualWatchStop', '5 SCAN', '5-1 Dual watch stop', 0x0e2, 1, 1, indexed(['AUTO', 'HOLD'])),
  ...perSide('scanDirection', '5 SCAN', '5-2 Scan direction', 0x0e4, 5, 1, indexed(['UP', 'DOWN'])),
  ...perSide('scanResume', '5 SCAN', '5-3 Scan resume', 0x0c9, 0, 8, indexed(['BUSY', 'HOLD', '1 s', '3 s', '5 s'])),

  setting('timeFormat', '8 CONFIG', '8-2 Time format', bits(0x0f9, 4, 1), indexed(['24 hour', '12 hour'])),
  setting('timeZone', '8 CONFIG', '8-3 Time zone', bits(0x0a8), TIME_ZONES),
  ...perSide('autoRepeaterShift', '8 CONFIG', '8-4 Auto repeater shift', 0x0e4, 2, 1, ON_OFF),
  setting('beep', '8 CONFIG', '8-8 Beep', BEEP, {
    kind: 'options',
    options: [
      { code: 0, label: 'OFF' },
      { code: 1, label: 'LOW' },
      { code: 3, label: 'HIGH' },
    ],
  }),
  ...perSide('rxCoverage', '8 CONFIG', '8-11 RX coverage', 0x0e3, 5, 1, indexed(['NORMAL', 'WIDE'])),
  setting('unit', '8 CONFIG', '8-12 Unit', bits(0x0a1), indexed(['METRIC', 'INCH'])),
  setting(
    'tot',
    '8 CONFIG',
    '8-14 TOT',
    bits(0x0aa),
    indexed(['OFF', '1 min', '2 min', '3 min', '5 min', '10 min', '20 min', '30 min']),
  ),
  setting('gpsDatum', '8 CONFIG', '8-16 GPS datum', bits(0x0af), {
    kind: 'options',
    options: [
      { code: 21, label: 'WGS-84' },
      { code: 179, label: 'TOKYO MEAN' },
    ],
  }),
  setting('gpsLog', '8 CONFIG', '8-17 GPS log', GPS_LOG, indexed(['OFF', '1 s', '2 s', '5 s', '10 s', '30 s', '60 s'])),

  setting('comOutput', '9 DATA', '9-1 COM port output', bits(0x548), indexed(['OFF', 'GPS OUT', 'PACKET', 'WAYPOINT'])),
  setting('dataSpeedAprs', '9 DATA', '9-2 Data speed, APRS', bits(0x534, 6, 1), indexed(['1200 bps', '9600 bps'])),
  setting('dataSpeedData', '9 DATA', '9-2 Data speed, data', bits(0x534, 5, 1), indexed(['1200 bps', '9600 bps'])),
  setting('dataSquelchTx', '9 DATA', '9-3 Data squelch, TX', bits(0x535, 5, 1), ON_OFF),

  setting('aprsCompass', '10 APRS', '10-1 APRS compass', bits(0x542), indexed(['NORTH UP', 'HEADING UP'])),
  ...['Mic-E', 'POSITION', 'WEATHER', 'OBJECT', 'ITEM', 'STATUS', 'OTHER'].map((name, n) =>
    setting(`aprsFilter${n}`, '10 APRS', `10-3 APRS filter, ${name}`, bits(0x538, n, 1), ON_OFF),
  ),
  setting('aprsModem', '10 APRS', '10-5 APRS modem', bits(0x534, 0, 1), ON_OFF),
  setting('aprsMute', '10 APRS', '10-6 APRS mute', bits(0x534, 1, 1), ON_OFF),
  ...['TX beacon', 'TX message', 'RX beacon', 'RX message', 'My packet', 'Call ringer', 'Range ringer', 'Message voice'].map(
    (name, i) => setting(`aprsRinger${i}`, '10 APRS', `10-8 APRS ringer, ${name}`, bits(0x539 + i), ON_OFF),
  ),
  setting(
    'aprsTxDelay',
    '10 APRS',
    '10-10 APRS TX delay',
    bits(0x547),
    indexed(['100 ms', '150 ms', '200 ms', '250 ms', '300 ms', '400 ms', '500 ms', '750 ms', '1000 ms']),
  ),
  // AprsCommon_Auto, bits 5-6 of 0x533: OFF = neither, ON = bit 6, SMART = bit 5.
  setting('beaconTx', '10 APRS', '10-14 Beacon TX', bits(0x533, 5, 2), {
    kind: 'options',
    options: [
      { code: 0, label: 'OFF' },
      { code: 2, label: 'ON' },
      { code: 1, label: 'SMART' },
    ],
  }),
  setting(
    'beaconInterval',
    '10 APRS',
    '10-14 Beacon TX interval',
    bits(0x52e),
    indexed(['30 s', '1 min', '2 min', '3 min', '5 min', '10 min', '15 min', '20 min', '30 min', '60 min']),
  ),
  setting('beaconRateLimit', '10 APRS', '10-14 Beacon TX rate limit', bits(0x52f), {
    kind: 'number',
    min: 5,
    max: 180,
    unit: 's',
  }),
  setting('beaconLowSpeed', '10 APRS', '10-14 Beacon TX low speed', bits(0x530), {
    kind: 'number',
    min: 1,
    max: 99,
    unit: '',
  }),
  setting('digiPath', '10 APRS', '10-15 Digi path', bits(0x52d), indexed(['OFF', 'WIDE1-1', 'WIDE1-1, WIDE2-1'])),
  setting('positionSet', '10 APRS', '10-19 My position set', bits(0x541), indexed(['GPS', 'MANUAL'])),
  setting('smartBeaconing', '10 APRS', '10-23 SmartBeaconing', bits(0x54a), indexed(['OFF', 'TYPE 1', 'TYPE 2', 'TYPE 3'])),
]

/** The groups, in menu order. */
export const MENU_GROUPS: readonly string[] = [...new Set(MENU_SETTINGS.map((s) => s.group))]

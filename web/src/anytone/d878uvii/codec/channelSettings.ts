// The less used settings of a channel, shown at the end of its dialog; the others are in channel.ts.

import { bits, indexed, ON_OFF, options, setting, type MenuSetting, type MenuValues } from '../../../codec/menu'
import { message, type Label } from '../../../codec/result'
import { offsetOf, type D878Image } from './image'
import { AES_KEYS, ARC4_KEYS, BASIC_KEYS, CHANNEL_KEYS, codeOptions } from './rowTables'
import type { RowTable } from './rows'
import { CHANNELS } from './tables'

const option = (name: string): Label => message(`anytone/d878uvii:option.${name}`)
const named = (...names: string[]): MenuValues => indexed(names.map(option))
const offOr = (...names: string[]): MenuValues => indexed(['OFF', ...names.map(option)])

/** The settings of a channel in use, by group; what only a digital or an analog channel has is left out of the other. */
export const channelSettings = (image: D878Image, place: number, analog: boolean, digital: boolean): MenuSetting[] => {
  const start = offsetOf(CHANNELS.record(place), CHANNELS.length)
  const field = (id: string, group: string, at: number, values: MenuValues, shift = 0, width = 8) =>
    setting(id, `anytone/d878uvii:channelGroup.${group}`, `anytone/d878uvii:channelMenu.${id}`, bits(start + at, shift, width), values)
  const keys = (table: RowTable): MenuValues => options([[0, 'OFF'], ...table.used(image).map((key): [number, Label] => [key + 1, String(key + 1)])])
  return [
    ...(analog
      ? [
          field('signalling', 'signalling', 0x1a, indexed(['OFF', 'DTMF', '2-tone', '5-tone']), 4, 4),
          field('dtmfCode', 'signalling', 0x1f, options(codeOptions(image, 'dtmf'))),
          field('twoToneCode', 'signalling', 0x1d, options(codeOptions(image, 'twoTone'))),
          field('fiveToneCode', 'signalling', 0x1e, options(codeOptions(image, 'fiveTone'))),
          field('pttId', 'signalling', 0x19, offOr('atStart', 'atEnd', 'both'), 0, 2),
        ]
      : []),
    ...(digital
      ? [
          field('basicKey', 'encryption', CHANNEL_KEYS.basic, keys(BASIC_KEYS)),
          field('extendedType', 'encryption', 0x3b, indexed(['AES', 'ARC4']), 5, 1),
          field('aesKey', 'encryption', CHANNEL_KEYS.aes, keys(AES_KEYS)),
          field('arc4Key', 'encryption', CHANNEL_KEYS.arc4, keys(ARC4_KEYS)),
          field('randomKey', 'encryption', 0x3b, ON_OFF, 1, 1),
          field('multipleKeys', 'encryption', 0x3b, ON_OFF, 0, 1),
        ]
      : []),
    field('aprsType', 'aprs', 0x35, offOr('analog', 'digital')),
    field('aprsReceive', 'aprs', 0x21, ON_OFF, 5, 1),
    field('aprsPttAnalog', 'aprs', 0x36, offOr('atStart', 'atEnd')),
    field('aprsPttDigital', 'aprs', 0x37, ON_OFF),
    field('aprsDigitalNumber', 'aprs', 0x38, indexed(['1', '2', '3', '4', '5', '6', '7', '8'])),
    field('aprsFrequencyNumber', 'aprs', 0x3c, indexed(['1', '2', '3', '4', '5', '6', '7', '8'])),
    field('aprsMute', 'aprs', 0x3b, ON_OFF, 3, 1),
    field('talkAround', 'other', 0x09, ON_OFF, 7, 1),
    field('reverse', 'other', 0x09, ON_OFF, 4, 1),
    field('autoScan', 'other', 0x34, ON_OFF, 4, 1),
    field('loneWorker', 'other', 0x21, ON_OFF, 7, 1),
    ...(digital
      ? [
          field('callConfirm', 'other', 0x09, ON_OFF, 6, 1),
          field('smsConfirm', 'other', 0x21, ON_OFF, 1, 1),
          field('smsForbidden', 'other', 0x3b, ON_OFF, 2, 1),
          field('noDataAck', 'other', 0x34, ON_OFF, 3, 1),
          field('talkerAlias', 'other', 0x3b, ON_OFF, 4, 1),
          field('noRoaming', 'other', 0x34, ON_OFF, 2, 1),
          field('ranging', 'other', 0x34, ON_OFF, 0, 1),
          field('simplex', 'other', 0x34, named('normal', 'simplex'), 1, 1),
          field('adaptiveTdma', 'other', 0x21, ON_OFF, 4, 1),
          field('dcdm', 'other', 0x21, offOr('doubleSlot', 'singleSlot'), 2, 2),
        ]
      : []),
  ]
}

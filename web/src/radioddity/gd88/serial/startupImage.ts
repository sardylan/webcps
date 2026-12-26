// The GD-88's startup image through its cable (areas.ts). Other things follow it in the radio's memory.

import type { Result } from '../../../codec/result'
import type { Link } from '../../../serial/link'
import { SPACE } from '../codec/startupImage'
import { PAGE_SIZE } from '../codec/image'
import { receiveArea, sendArea } from './areas'

const ADDRESS = 0x80040000

export const receiveStartupImage = (link: Link, onProgress: (received: number, total: number) => void): Promise<Result<Uint8Array>> =>
  receiveArea(link, ADDRESS, SPACE / PAGE_SIZE, onProgress)

export const sendStartupImage = (link: Link, bytes: Uint8Array, onProgress: (sent: number, total: number) => void): Promise<Result<void>> =>
  sendArea(link, ADDRESS, bytes, [], onProgress)

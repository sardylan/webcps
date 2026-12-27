// What the shared editor (Editor.tsx) needs from a radio. Each radio implements it in its own
// folder (<brand>/<radio>/ui/model.ts) on top of its codec; the editor itself knows no radio.
// A TextKey is the key of a text in the locales/ files, drawn in the language of the moment; what
// a function returns is the text itself.

import type { ComponentType } from 'react'
import type { Label, Result } from '../codec/result'
import type { Device } from '../devices'
import type { TransferOptions } from '../serial/port'
import type { SerialSupport } from '../serial/support'

export type TextKey = string

/** An image loaded in the page: never changed in place, every edit makes a new one. */
export interface ModelImage {
  fileName: string
  bytes: Uint8Array
}

/** A channel as the list shows it: texts already formatted by the radio's model. */
export interface ChannelView {
  slot: number
  used: boolean
  /** True when the channel cannot be switched off (home channels). */
  fixed?: boolean
  /** True for a place that holds no channel, not even one switched off. */
  empty?: boolean
  name: string
  rxHz: number
  /** Short texts, empty when there is nothing to show. */
  shift: string
  squelch: string
  power: string
  skip: string
  step: string
  mode: string
}

/** A group of slots with its own tab, for example a side of the radio, the PMS memories or a zone. */
export interface ChannelTab {
  id: string
  label: Label
}

export interface ChannelDialogProps<I extends ModelImage> {
  image: I
  slot: number
  changed: boolean
  /** Called with the image holding the saved channel; the dialog then closes. */
  onSave: (image: I) => void
  onRevert: () => void
  onClose: () => void
}

export interface SettingsPanelProps<I extends ModelImage> {
  image: I
  /** The image as it was opened or read, to compare with. */
  loaded: I
  /** True when the settings differ from the loaded image. */
  changed: boolean
  onSave: (image: I) => void
  /** Tells whether the form holds settings typed but not saved into the image. */
  onTyped: (typed: boolean) => void
  onRevert: () => void
}

/** A tab with settings of the radio. */
export interface PanelTab<I extends ModelImage> {
  /** Not the id of a channel tab. */
  id: string
  label: TextKey
  /** Why this image holds none of them, or null when it does. */
  missing?: (image: I) => string | null
  changed: (a: I, b: I) => boolean
  restore: (image: I, source: I) => I
  Panel: ComponentType<SettingsPanelProps<I>>
}

/** What can be done with the channels of a tab as a whole. Slots given together are always of one tab. */
export interface ChannelArrange<I extends ModelImage> {
  /** Channels trade places only within a group; null for one that stays where it is and cannot be removed. */
  groupOf: (slot: number) => string | null
  /** Puts in each of `slots` the channel that is in the same place of `from`: the same slots in another order. */
  order: (image: I, slots: readonly number[], from: readonly number[]) => I
  /** Leaves the slots as ones never used. */
  remove: (image: I, slots: readonly number[]) => I
  /** What else goes with removed channels: asked before removing some, and before deleting all in place of the usual text. */
  removeText?: TextKey
  clearText?: TextKey
  /** Puts back every channel of a tab, and what refers to them. */
  restore: (image: I, source: I, slots: readonly number[]) => I
}

/** The texts of the cable dialog, which may hold formatting (Rich.tsx); each radio is started in its own way. */
export interface CableGuide {
  connect: TextKey
  prepare: TextKey
  /** A mistake to avoid while preparing the radio. */
  prepareWarning?: TextKey
  startRead: TextKey
  /** For a radio that can be written. */
  startWrite?: TextKey
  /** What to know before reading again, below the steps. */
  readNote?: TextKey
  /** How Windows users get the driver of the cable. */
  windowsDriver: TextKey
  /** Why reading may fail in this browser, or null. */
  readWarning?: TextKey | null
  /** What writing replaces, and what the radio keeps. */
  writeWarning?: TextKey
  /** What to do after a writing that was stopped, in place of writing again. */
  writeStopped?: TextKey
  /**
   * The radio's USB port exists only while the radio is on: the port is then chosen after the
   * radio is put in clone mode.
   */
  portAfterPrepare?: boolean
}

export interface Cable<I extends ModelImage> {
  guide: CableGuide
  /** Bytes of a whole transfer, for the progress bar before the first byte arrives. */
  transferSize: number
  read: (port: SerialPort, options: TransferOptions) => Promise<Result<Uint8Array>>
  /** Missing while the page cannot write to this radio. */
  write?: (port: SerialPort, image: I, options: TransferOptions) => Promise<Result<void>>
  /** Wraps what the radio sent as an image. */
  fromRadio: (bytes: Uint8Array) => Result<I>
  /** Shown once an image was read. */
  readNotice: TextKey
  /** Why this image cannot be written to the radio, or null when it can. */
  writeBlocked: (image: I) => string | null
  /** A warning shown before writing this image (for example, made for another radio), or null. */
  writeCheck?: (image: I) => string | null
}

/** A kind of file the image can be saved as. */
export interface SaveFormat<I extends ModelImage> {
  /** Short name on the button, such as ".img". */
  label: string
  /** What the file is for, as the button's tooltip. */
  title: TextKey
  /** Why this image cannot be saved so, or null when it can. */
  blocked: (image: I) => string | null
  file: (image: I) => { name: string; bytes: Uint8Array }
}

export interface RadioModel<I extends ModelImage> {
  device: Device
  /** File types offered by the file chooser. */
  accept: string
  /** Pages of their own for other memories of the radio, by their address beside this one; they open in a new tab. */
  links?: readonly { label: TextKey; title: TextKey; path: string }[]
  load: (fileName: string, bytes: Uint8Array) => Result<I>
  /** Shown once a file was loaded. */
  loadedNotice: (image: I) => string
  Welcome: ComponentType<{ serial: SerialSupport }>
  /** The kinds of file the image can be saved as; the first is the main one. */
  saveFormats: readonly SaveFormat<I>[]
  /** Shown once a file was saved; `what` lists the changes. */
  exportedNotice: (name: string, what: string) => string

  /** Empty for a radio that shows its channels in a panel of its own. */
  tabs: (image: I) => readonly ChannelTab[]
  /** How many panels have their tab before the ones of the channels; none when missing. */
  panelsBefore?: number
  tabOf: (slot: number) => string
  slotLabel: (slot: number) => string
  channels: (image: I) => ChannelView[]
  isChanged: (a: I, b: I, slot: number) => boolean
  setEnabled: (image: I, slot: number, enabled: boolean) => I
  restoreChannel: (image: I, source: I, slot: number) => I
  /** For a radio with channel tabs: each one is a table of items (doc/guidelines/radio.md). */
  arrange?: ChannelArrange<I>
  ChannelDialog: ComponentType<ChannelDialogProps<I>>

  /** The tabs that are not lists of channels: the radio's settings. */
  panels: readonly PanelTab<I>[]

  cable: Cable<I>
}

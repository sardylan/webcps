// The GD-88 in the shared editor: its codec, tabs and cable.

import type { ComponentType } from 'react'
import { tr } from '../../../i18n'
import type { PanelTab, RadioModel, SettingsPanelProps, TextKey } from '../../../ui/model'
import { GD88 } from '../../devices'
import { renumbered, restoreZones, zonesChanged } from '../codec/arrange'
import { isChanged, readChannels, restoreChannel } from '../codec/channel'
import { contactsChanged, readContacts } from '../codec/contact'
import { restoreAllContacts } from '../codec/contactOrder'
import { loadImage, MAX_PAGES, PAGE_SIZE, type Gd88Image } from '../codec/image'
import { restoreLists } from '../codec/listOrder'
import { listsChanged, RX_GROUPS, SCAN_LISTS } from '../codec/lists'
import { restoreSettings, SETTINGS_TABS, settingsChanged, type SettingsTab } from '../codec/settings'
import { readZones } from '../codec/zone'
import { readRadio, writeRadio } from '../serial/radio'
import { ChannelDialog, Contacts, Lists, RadioInfo, Settings, Welcome } from './parts'
import { placeOf, slotLabel, slotOf } from './slots'
import { viewOf } from './view'
import { ZonesPanel } from './ZonesPanel'

const FILE_NAME = 'GD88-radio.bin'
/** The size of a radio with few channels, until the radio tells its own. */
const USUAL_SIZE = 57 * PAGE_SIZE
const LISTS = [RX_GROUPS, SCAN_LISTS]

/** Some settings refer to channels, whose numbers may have changed since the image was loaded. */
const settingsTab = (
  id: string,
  label: TextKey,
  tabs: readonly SettingsTab[],
  Panel: ComponentType<SettingsPanelProps<Gd88Image>>,
): PanelTab<Gd88Image> => ({
  id,
  label,
  changed: (loaded, image) => tabs.some((tab) => settingsChanged(renumbered(loaded, image), image, tab)),
  restore: (image, loaded) => tabs.reduce((next, tab) => restoreSettings(next, renumbered(loaded, image), tab), image),
  Panel,
})

export const gd88: RadioModel<Gd88Image> = {
  device: GD88,
  accept: '.bin',
  // They are not in the image.
  links: [
    { label: 'radioddity/gd88:ids.link', title: 'radioddity/gd88:ids.linkTitle', path: 'gd88-ids' },
    { label: 'radioddity/gd88:startup.link', title: 'radioddity/gd88:startup.linkTitle', path: 'gd88-startup' },
  ],
  load: loadImage,
  loadedNotice: (image) => tr('radioddity/gd88:file.loaded', { file: image.fileName }),
  Welcome,
  saveFormats: [
    {
      label: '.bin',
      title: 'radioddity/gd88:file.binTitle',
      blocked: () => null,
      file: (image) => ({ name: image.fileName, bytes: image.bytes }),
    },
  ],
  exportedNotice: (name, what) => tr('radioddity/gd88:file.saved', { file: name, changes: what }),

  // The channels are in the panel of the zones, which come and go.
  tabs: () => [],
  tabOf: () => '',
  slotLabel,
  channels: (image) => {
    const contacts = new Map(readContacts(image).map((c) => [c.id, c.name]))
    return readZones(image).flatMap((zone) => readChannels(image, zone.index).map((c, i) => viewOf(c, slotOf(zone.index, i), contacts)))
  },
  isChanged: (loaded, image, slot) => isChanged(renumbered(loaded, image), image, placeOf(slot).zone, placeOf(slot).index),
  setEnabled: (image) => image,
  restoreChannel: (image, loaded, slot) => restoreChannel(image, renumbered(loaded, image), placeOf(slot).zone, placeOf(slot).index),
  ChannelDialog,

  panels: [
    settingsTab('radio-info', 'radioddity/gd88:tab.info', ['device'], RadioInfo),
    settingsTab('settings', 'radioddity/gd88:tab.settings', SETTINGS_TABS, Settings),
    { id: 'contacts', label: 'radioddity/gd88:tab.contacts', changed: contactsChanged, restore: restoreAllContacts, Panel: Contacts },
    {
      id: 'lists',
      label: 'radioddity/gd88:tab.lists',
      changed: (loaded, image) => LISTS.some((kind) => listsChanged(renumbered(loaded, image), image, kind)),
      restore: (image, loaded) => LISTS.reduce((next, kind) => restoreLists(next, renumbered(loaded, image), kind), image),
      Panel: Lists,
    },
    { id: 'zones', label: 'radioddity/gd88:tab.zones', changed: zonesChanged, restore: restoreZones, Panel: ZonesPanel },
  ],

  cable: {
    transferSize: USUAL_SIZE,
    read: readRadio,
    write: (port, image, options) => writeRadio(port, image.bytes, options),
    fromRadio: (bytes) => loadImage(FILE_NAME, bytes),
    readNotice: 'radioddity/gd88:file.read',
    writeBlocked: (image) => (image.bytes.length > MAX_PAGES * PAGE_SIZE ? tr('radioddity/gd88:file.writeBlocked') : null),
    guide: {
      windowsDriver: 'radioddity:windowsDriver',
      connect: 'radioddity/gd88:guide.connect',
      prepare: 'radioddity/gd88:guide.prepare',
      startRead: 'radioddity/gd88:guide.startRead',
      startWrite: 'radioddity/gd88:guide.startWrite',
      writeWarning: 'radioddity/gd88:guide.writeWarning',
    },
  },
}

import type { SettingsPanelProps, TextKey } from '../../../ui/model'
import { SettingsForm } from '../../../ui/SettingsForm'
import type { D878Image } from '../codec/image'
import { SETTINGS_PARTS, settingsOf, textsOf, type SettingsPartId } from '../codec/settings'

const TEXTS: Partial<Record<SettingsPartId, TextKey>> = {
  startup: 'anytone/d878uvii:texts.startup',
  radio: 'anytone/d878uvii:texts.radio',
  dmr: 'anytone/d878uvii:texts.dmr',
  repeaters: 'anytone/d878uvii:texts.repeaters',
  aprs: 'anytone/d878uvii:texts.aprs',
  signalling: 'anytone/d878uvii:texts.signalling',
}

/** The settings of the radio (codec/settings.ts), saved together. */
export function SettingsPanel({ image, changed, onSave, onTyped, onRevert }: SettingsPanelProps<D878Image>) {
  return (
    <SettingsForm
      bytes={image.bytes}
      parts={SETTINGS_PARTS.map((part) => ({
        id: part,
        title: `anytone/d878uvii:part.${part}`,
        textsTitle: TEXTS[part],
        menu: settingsOf(image, part),
        texts: textsOf(part),
      }))}
      changed={changed}
      onSave={(bytes) => onSave({ ...image, bytes })}
      onTyped={onTyped}
      onRevert={onRevert}
    />
  )
}

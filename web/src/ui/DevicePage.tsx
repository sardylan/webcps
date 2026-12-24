import { useEffect, useState } from 'react'
import { Editor } from './Editor'
import type { ModelImage, RadioModel } from './model'
import { readSettings, writeSettings, type Settings } from './settings'

interface Props<I extends ModelImage> {
  model: RadioModel<I>
}

/** The page of one radio: its editor, with the display settings kept in the browser. */
export function DevicePage<I extends ModelImage>({ model }: Props<I>) {
  const [settings, setSettings] = useState<Settings>(() => ({ ...readSettings(), device: model.device.id }))

  useEffect(() => writeSettings(settings), [settings])

  return <Editor model={model} settings={settings} onSettings={(change) => setSettings((s) => ({ ...s, ...change }))} />
}

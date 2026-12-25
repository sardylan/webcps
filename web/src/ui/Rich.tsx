import { Trans } from 'react-i18next'

interface Props {
  /** The key of a text that may hold <strong>, <em> and <code>. */
  id: string
  values?: Readonly<Record<string, string | number>>
}

/** A text with formatting inside. */
export function Rich({ id, values }: Props) {
  return <Trans i18nKey={id as never} values={values} />
}

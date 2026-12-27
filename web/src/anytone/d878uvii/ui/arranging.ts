import { tr } from '../../../i18n'
import type { ItemsOptions } from '../../../ui/items'
import { isPartChanged, orderItems, removeItems, restoreItems, type ItemKind } from '../codec/arrange'
import type { D878Image } from '../codec/image'
import { canBeNamed } from '../codec/references'

interface Arranged {
  image: D878Image
  loaded: D878Image
  kind: ItemKind
  /** The places of the rows, which may be only some of the items. */
  places: readonly number[]
  onSave: (image: D878Image) => void
}

/** What every table of this radio does with its items (useItems), whatever they are. */
export const arranged = ({ image, loaded, kind, places, onSave }: Arranged): Pick<ItemsOptions, 'count' | 'onOrder' | 'onRemove' | 'removeText' | 'atLeast' | 'clear' | 'onRevert'> => {
  const used = kind.used(image)
  const placesOf = (indexes: readonly number[]) => indexes.flatMap((i) => places.slice(i, i + 1))
  const named = canBeNamed(kind.id)
  const text = named ? tr(`anytone/d878uvii:gone.${kind.id}`) : tr('anytone/d878uvii:gone.nothing')
  return {
    count: places.length,
    onOrder: kind.parts ? (order) => onSave(orderItems(image, kind, places, placesOf(order))) : undefined,
    onRemove: (indexes) => onSave(removeItems(image, kind, placesOf(indexes))),
    removeText: named ? () => text : undefined,
    // Among the rows of a search the others are not counted.
    atLeast: kind.first && places.length === used.length ? 1 : 0,
    clear: {
      text: kind.first ? tr('anytone/d878uvii:gone.oneLeft', { text }) : text,
      onClear: used.length === 0 ? null : () => onSave(removeItems(image, kind, used, tr('anytone/d878uvii:entries.newName', { number: 1 }))),
    },
    onRevert: isPartChanged(loaded, image, kind.areas) ? () => onSave(restoreItems(image, loaded, [kind])) : null,
  }
}

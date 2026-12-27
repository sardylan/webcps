import { describe, expect, it } from 'vitest'
import { addChannel, arrangeChannels, channelTotal, renumbered, restoreZones } from './arrange'
import { isChanged, readChannel, readChannels, restoreChannel, writeChannel } from './channel'
import { contactsChanged, readContact, readContacts, writeContact } from './contact'
import { arrangeContacts, MAX_CONTACTS, restoreAllContacts } from './contactOrder'
import { contactCount, loadImage, zonesOffset, type Gd88Image } from './image'
import { restoreLists } from './listOrder'
import { listsChanged, readList, RX_GROUPS, writeList } from './lists'
import { sampleBytes } from './sample.test-helper'
import { readZones } from './zone'

const value = <T>(r: { ok: true; value: T } | { ok: false }): T => {
  if (!r.ok) throw new Error('failed')
  return r.value
}
/** Contacts 1 Local, 2 N0CALL and 3 All; the RX group has 3 and 1, and a number of no contact. */
const loaded = ((): Gd88Image => {
  const bytes = sampleBytes()
  bytes.set([3, 0, 1, 0, 9, 0], RX_GROUPS.offset + RX_GROUPS.length + RX_GROUPS.members)
  return value(loadImage('radio.bin', bytes))
})()
/** The contact each channel calls and the members of the group, by name. */
const calls = (image: Gd88Image) => {
  const name = (id: number) => readContacts(image)[id - 1]?.name ?? id
  return [
    readZones(image).flatMap((zone) => readChannels(image, zone.index).map((c) => [c.name, name(c.contactId)])),
    readList(image, RX_GROUPS, 2).members.map(name),
  ]
}
const image = arrangeContacts(loaded, [3, 1, 2])

describe('the order of the contacts', () => {
  it('changes, and channels and RX groups keep their contacts', () => {
    expect(readContacts(image).map((c) => [c.id, c.name, c.dmrId])).toEqual([[1, 'All', 0xffffff], [2, 'Local', 9], [3, 'N0CALL', 1234567]])
    expect(calls(image)).toEqual(calls(loaded))
    expect(readList(image, RX_GROUPS, 2).members).toEqual([1, 2, 9])
    // The high bits beside the contact's number are something else.
    const last = value(loadImage('radio.bin', image.bytes)).bytes
    expect(last.filter((byte, i) => byte !== loaded.bytes[i] && i > 0x1b800).length).toBe(2)
  })

  it('is as loaded once moved back or restored', () => {
    expect(arrangeContacts(image, [2, 3, 1]).bytes).toEqual(loaded.bytes)
    const edited = value(writeContact(image, { ...readContact(image, 1), name: 'Other' }))
    expect(contactsChanged(loaded, edited)).toBe(true)
    expect(restoreAllContacts(edited, loaded).bytes).toEqual(loaded.bytes)
  })

  it('does not make channels and lists changed, and they are restored with the right contact', () => {
    const source = renumbered(loaded, image)
    expect(isChanged(source, image, 0, 1)).toBe(false)
    expect(listsChanged(source, image, RX_GROUPS)).toBe(false)
    const called = value(writeChannel(image, 0, 1, { ...readChannel(image, 0, 1), contactId: 3 }))
    expect(isChanged(renumbered(loaded, called), called, 0, 1)).toBe(true)
    expect(restoreChannel(called, renumbered(loaded, called), 0, 1).bytes).toEqual(image.bytes)
    const listed = value(writeList(image, RX_GROUPS, 2, { name: 'Group two', members: [3] }))
    expect(restoreLists(listed, renumbered(loaded, listed), RX_GROUPS).bytes).toEqual(image.bytes)
  })

  it('goes with moved and new channels', () => {
    const both = addChannel(arrangeContacts(arrangeChannels(image, 0, [1, 0]), [2, 3, 1]), 0)
    expect(readContacts(both)).toEqual(readContacts(loaded))
    expect(restoreAllContacts(restoreZones(both, loaded), loaded).bytes).toEqual(loaded.bytes)
    const zonesOnly = restoreZones(arrangeChannels(image, 0, [1, 0]), loaded)
    expect(calls(zonesOnly)).toEqual(calls(loaded))
  })

  it('removes contacts, also from channels and RX groups', () => {
    const fewer = arrangeContacts(loaded, [2, 3])
    expect(readContacts(fewer).map((c) => [c.id, c.name])).toEqual([[1, 'N0CALL'], [2, 'All']])
    expect(readList(fewer, RX_GROUPS, 2).members).toEqual([2, 9])
    expect(readChannel(loaded, 0, 1).contactId).toBe(1)
    expect([readChannel(fewer, 0, 1).contactId, readChannel(fewer, 1, 0).contactId]).toEqual([0, 1])
    expect(contactsChanged(loaded, fewer)).toBe(true)
    const back = restoreAllContacts(fewer, loaded)
    expect(readContacts(back)).toEqual(readContacts(loaded))
    expect([readChannel(back, 0, 1).contactId, readChannel(back, 1, 0).contactId]).toEqual([0, 2])
  })

  it('adds contacts, and moves the zones when they need another page', () => {
    const more = arrangeContacts(loaded, [1, null, 2, 3])
    expect(readContact(more, 2)).toEqual({ id: 2, typeCode: 4, name: 'TG 4', dmrId: 1 })
    expect(calls(more)).toEqual(calls(loaded))
    const plain = value(writeList(loaded, RX_GROUPS, 2, { name: 'Group two', members: [3, 1] }))
    // 1 KiB holds 64 contacts, and the zones start in the middle of a page.
    const many = arrangeContacts(plain, [3, 1, 2, ...Array.from({ length: 62 }, () => null)])
    expect(zonesOffset(many) - zonesOffset(plain)).toBe(2_048)
    expect(many.bytes.length - plain.bytes.length).toBe(2_048)
    const opened = value(loadImage('radio.bin', many.bytes))
    expect([contactCount(opened), channelTotal(opened)]).toEqual([65, 3])
    expect(calls(opened)).toEqual(calls(plain))
    expect(isChanged(renumbered(plain, many), many, 0, 1)).toBe(false)
    expect(restoreAllContacts(many, plain).bytes).toEqual(plain.bytes)
  })

  it('has contacts once each, at least one and as many as the radio holds', () => {
    for (const order of [[], [1, 1, 2], [1, 2, 4], Array.from({ length: MAX_CONTACTS + 1 }, () => null)]) {
      expect(() => arrangeContacts(loaded, order)).toThrow(RangeError)
    }
  })
})

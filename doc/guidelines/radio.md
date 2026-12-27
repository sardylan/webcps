# Guidelines for every radio

Generic rules that every radio of WebCPS follows, whatever its brand. The key words MUST, MUST NOT, SHOULD
and MAY are used as in RFC 2119. A radio that cannot follow a rule says why in the code.

## Branches

- Work on a radio MUST be done on a branch of its own, `feature/radio-<brand>-<name>`, with the names of the
  radio's folder in `web/src/`: `feature/radio-anytone-d878uvii`.
- The branch MUST stay until the job on that radio is done, also after some of its pull requests are merged.
- The branch MUST be kept aligned with `develop`, by merging `develop` into it, and its pull requests MUST go to
  `develop`.

## Tables of items

A table that lists items of the radio, whatever they are (channels, zones, contacts, lists, members of a
list, radio IDs...), MUST have:

| Control | What it does |
|---------|--------------|
| **Add** | a button that adds an item |
| **Remove** | a button on each row |
| **Checkboxes** | one on each row and one for all of them, for actions on several items at once: at least removing and moving them |
| **Order** | each item can be moved with buttons, and by dragging it |
| **Revert all changes** | a button that puts the whole table back as it was loaded; it MUST ask for confirmation |
| **Delete all** | a button that removes every item; it MUST ask for confirmation |

- A control with nothing to do is disabled, not hidden. Only the actions on the selected items MAY appear
  when something is selected.
- Moving or removing an item MUST also update what refers to it (a zone, a scan list, a bank, a setting...), so
  that nothing points to another item by mistake.
- Where the radio needs at least one item, removing the last one is not possible, and *Delete all* leaves a new
  one. The question before it says so.

What the radio itself fixes is left out, and only that:

- **An order that is not free**, such as the list of all radio IDs, which the radio needs sorted: no moving.
- **Places that always exist**, such as the home channels, one for each band: no adding, removing or moving.
- **Forms drawn as a table**, whose rows are not items, such as the values of SmartBeaconing: this rule does not
  apply.

**In the code:** `useItems` (`web/src/ui/items.tsx`) draws all these controls, and a new table MUST use it. The
shared list of channels already does: a radio says how to order, remove and restore its channels in
`RadioModel.arrange` (`web/src/ui/model.ts`).

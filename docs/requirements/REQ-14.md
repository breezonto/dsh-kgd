# REQ-14 — New-document controls left of the tabs

> The Document for entity picker and Open or create button were removed by
> [REQ-16](REQ-16.md) in favor of the working directory and New file control.

> The Documents summary/count was removed by [REQ-15](REQ-15.md).

## Summary

Move the **Document for entity** picker and **Open or create** button to the
left of the document tabs in the row above the editor.

## Motivation

The picker/button belong with the tabs as creation actions; placing them to the
left keeps the tabs and their creation controls together and reads
left-to-right as create → choose tab.

## Behaviour

- The top row order is: **Document for entity** picker and **Open or create**
  button, then the horizontally scrollable document tabs. (The earlier
  Documents summary/count was removed by REQ-15.)
- The tabs still fill the remaining width; the row wraps at narrow widths.
- Tab selection, drag reorder, close/delete, and creation behavior are
  unchanged.

## Design notes / constraints

- Reorder the nav children in `DocumentCanvas`.
- Remove the right-aligned `margin-left: auto` from `.dsw-kgd-nav-new`.

## Acceptance criteria

- [x] Picker and Open or create render to the left of the document tabs.
- [x] Document tabs still scroll horizontally and reorder/delete as before.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

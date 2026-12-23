# REQ-14 — New-document controls left of the tabs

## Summary

Move the **Document for entity** picker and **Open or create** button to the
left of the document tabs in the row above the editor.

## Motivation

The picker/button belong with the tabs as creation actions; placing them to the
left keeps the tabs and their creation controls together and reads
left-to-right as create → choose tab.

## Behaviour

- The top row order is: **Documents** summary, **Document for entity** picker
  and **Open or create** button, then the horizontally scrollable document
  tabs.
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

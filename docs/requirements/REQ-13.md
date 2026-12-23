# REQ-13 — Tabs above the editor, toolbar in the right panel

> The toolbar placement was later changed by [REQ-18](REQ-18.md): it now pops
> up near selected text instead of living in the right-side panel.

> Control ordering revised by [REQ-14](REQ-14.md): the Document for entity
> picker and Open or create button now sit to the left of the tabs.

## Summary

Put the document tab row at the top of the editing area and move the formatting
toolbar into the right-side editor panel.

## Motivation

The previous vertical left columns consumed width and separated the tabs from
the editor. The right panel already hosts document metadata; editor options
belong there too, leaving the editing area full width with only the tab row
above it.

## Behaviour

- The row above the editor contains the document summary, horizontally
  scrollable document tabs, and the **Document for entity** / **Open or
  create** controls.
- The formatting toolbar renders inside the right-side editor panel, above its
  metadata sections.
- The main editing area contains only the Tiptap document body (and its
  loading/error state).
- Tab drag/reorder uses horizontal before/after positions again.
- Closing/folding the right-side editor hides the formatting toolbar with that
  panel; the Tiptap body remains usable.

## Design notes / constraints

- `DocumentEditor` owns the Tiptap instance/toolbar and portals the toolbar via
  `react-dom` into a host rendered by `DocumentEditorPanel`; the host is shared
  through a module-level node store.
- `DocumentCanvas` returns to a column layout with a top nav row and the
  editor below.
- `react-dom` is a shared platform module and is now required by the client
  entry.

## Acceptance criteria

- [x] Document tabs render above the editor.
- [x] Formatting toolbar renders in the right-side editor panel.
- [x] Document selection, drag reorder, and delete still work.
- [x] The editor area is no longer squeezed by a left toolbar column.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

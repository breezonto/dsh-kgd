# REQ-18 — Selection-popup formatting toolbar

## Summary

Show the editor formatting toolbar as a floating popup near the selected text,
and remove it from the right-side editor panel.

## Motivation

Formatting acts on the current text selection, so the controls belong next to
the selection instead of occupying permanent space in the right panel. This
keeps the right panel focused on the Working directory and document metadata.

## Behaviour

- When the Tiptap editor has a non-empty selection and is focused, a
  fixed-position formatting toolbar appears near the selection.
- It contains the heading selector, B/I/U/S, lists, quote, code, and
  undo/redo. The Search button remains removed.
- The toolbar flips below the selection when there is not enough room above;
  its horizontal position is clamped to the viewport.
- The toolbar is not shown when the selection is empty, the editor is not
  focused, or the Ctrl+Enter search palette is open.
- Clicking toolbar buttons keeps the editor selection (button `mousedown` is
  prevented); interacting with the heading select keeps the toolbar visible
  while focus is in the toolbar.
- The right-side editor panel no longer renders or hosts the formatting
  toolbar. It still contains the Working directory field and document
  metadata.

## Design notes / constraints

- `DocumentEditor` renders the toolbar in a `.dsw-kgd-selection-toolbar`
  wrapper with `position: fixed`; it uses the shared menu surface/elevation
  tokens so it matches the theme.
- Selection coordinates come from the DOM selection bounding rect, falling
  back to `editor.view.coordsAtPos`.
- The client entry no longer requires `react-dom`; the toolbar is rendered
  directly in the editor component tree.

## Acceptance criteria

- [x] Selecting text in the editor shows the toolbar near the selection.
- [x] The toolbar hides on empty selection/blur or while the search palette is
  open.
- [x] The toolbar no longer appears in the right-side panel.
- [x] Formatting actions still operate on the selection.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

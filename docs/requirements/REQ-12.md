# REQ-12 — Vertical left tabs and editor toolbar

> Layout superseded by [REQ-13](REQ-13.md): document tabs moved back above
> the editor and the editor toolbar moved into the right-side panel.
> The toolbar **Search** button was later removed by [REQ-17](REQ-17.md).

## Summary

Move the document tabs to a vertical left sidebar and the editor formatting
toolbar to a vertical column immediately left of the editor body.

## Motivation

The horizontal top navigation and toolbar consumed vertical space and did not
match the user's preferred left-side layout for working with many documents.

## Behaviour

- The Ontology Documents view uses three left-to-right columns:
  - a left document sidebar containing the summary, vertically stacked
    document tabs, and the **Document for entity** / **Open or create**
    controls;
  - a narrow vertical **formatting toolbar** (`Search`, heading selector,
    `B`, `I`, `U`, `S`, `List`, `1.`, `Quote`, `Code`, `Undo`, `Redo`, with
    horizontal separators);
  - the Tiptap editor body filling the remaining width.
- Document tabs stack vertically and scroll independently. Dragging now uses
  vertical before/after positions; the order still persists in
  `documentOrder`.
- The toolbar no longer renders above the editor and the document navigation
  no longer renders across the top.
- All existing tab, toolbar, palette, and persistence behavior is otherwise
  unchanged.

## Design notes / constraints

- The root `.dsw-kgd` becomes a row; `.dsw-kgd-nav` is a fixed-width left
  column; `.dsw-kgd-main` is a row containing the vertical toolbar and the
  editor scroll area.
- Drag position checks use `clientY` against the tab's vertical midpoint.
- Drop indicators render as horizontal lines at the tab's top/bottom edge.

## Acceptance criteria

- [x] Document tabs are vertical on the left.
- [x] The formatting toolbar is vertical immediately left of the editor.
- [x] Document tabs can still be selected, dragged to reorder, and deleted.
- [x] New document controls remain available in the left sidebar.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

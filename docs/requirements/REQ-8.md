# REQ-8 — Plaza-style document tabs

## Summary

Make the top document tabs behave like `dsh-plaza` tabs: persist drag-reorder,
delete with a close control, and show only the document title.

## Motivation

The top document list showed the title, bound entity, and `→`/`←` counts per
document, which was noisy and duplicated the right-side metadata panel. Document
tabs should be compact like Plaza's data-view tabs and support the same
create/delete/reorder interactions.

## Behaviour

- Each document tab shows only its title (the filename-like label).
- Document tabs form a `tablist`; the selected tab is marked active.
- Drag a tab label left or right to reorder the document tabs; a before/after
  indicator shows the drop position, and the new `documentOrder` persists
  through Plaza's workspace record.
- Each tab has a `×` close control that deletes that document (using the same
  document model deletion as the right panel; if the active document is
  deleted, the neighbor becomes active).
- Creation still uses the **Document for entity** picker and **Open or
  create** button in the top bar.
- Bound entity, reference/backlink counts, and all other metadata are shown in
  the right-side editor panel.

## Design notes / constraints

- Add a pure `reorderDocument(workspace, sourceId, targetId, after)` operation
  to `src/client.documents.js` and cover it with unit tests.
- Reuse the Plaza tab drag/drop pattern: `draggable` label, before/after drop
  hints, and no legacy left list.
- Tab close deletes the document immediately; the existing right-panel delete
  flow remains available as well.

## Acceptance criteria

- [x] Document tabs show only the document title.
- [x] Tabs can be reordered by dragging and the order persists.
- [x] Each tab has a `×` delete control.
- [x] Entity and reference/backlink metadata remain in the right panel.
- [x] Creating a document through the picker adds a tab.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

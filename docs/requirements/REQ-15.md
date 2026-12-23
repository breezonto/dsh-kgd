# REQ-15 — Remove the Documents summary from the tab row

## Summary

Remove the **Documents** label and the `N documents · M relationships` count
from the left of the document tab row.

## Motivation

The summary consumed horizontal space ahead of the tabs. Workspace totals are
already available in the right-side metadata panel's statistics.

## Behaviour

- The row above the editor starts with the **Document for entity** picker and
  **Open or create** button, followed by the document tabs.
- No **Documents** heading or document/relationship count renders in that row.
- The right-side panel keeps its workspace/graph statistics.

## Design notes / constraints

- Remove the `.dsw-kgd-nav-summary` markup and its unused styles.
- Remove the unused canvas-level `buildRelationships` memo and the
  `documentsCount`/`relationshipsCount` strings.

## Acceptance criteria

- [x] The Documents label and counts are gone from the tab row.
- [x] Picker/button and document tabs remain in the row.
- [x] Right-panel workspace statistics still render.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

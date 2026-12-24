# REQ-20 — Open tabs are files; + opens the workspace explorer

## Summary

The document tab bar represents open files, not every file in the workspace.
Closing a tab keeps its file; **+** opens the workspace file explorer to open
or create documents.

## Behaviour

- `workspace.documents` mirrors all `.md` files; `workspace.documentOrder`
  lists the open tabs in display order.
- On workspace load, open tabs come from the record's `documentOrder`, filtered
  to files that still exist. A new workspace starts with no open tabs.
- **+** opens the chat-session-style workspace file explorer (REQ-24).
  Already-open files are marked; selecting a closed file appends it to the open
  tabs and makes it active.
- **New document** in the explorer creates the `.md` file and opens it as a tab.
- **×** removes a tab from the open tabs and selects a neighbor; the file is not
  deleted. Right-panel **Delete document** is the only path that deletes a file.
- Links to closed files open them and add the tab; all workspace files remain
  part of search, relationships, and the Host transform.
- Changing the Plaza workspace closes the previous workspace's tabs and loads
  the new workspace's files.

## Design notes / constraints

- `closeDocument()` removes an id from `documentOrder` and repairs the active
  id without touching `documents`.
- `activateDocument()` appends a closed file to `documentOrder` before making
  it active.
- `buildRelationships()` iterates all `documents` (open tabs first, then closed
  files), so closed files still contribute edges and backlinks.
- The explorer reads `workspace.documents`; it does not read browser-local
  files or add files from outside the workspace.

## Acceptance criteria

- [x] Tab **×** closes the tab and keeps the file.
- [x] **+** opens the workspace file explorer.
- [x] Choosing a closed file opens it as a tab.
- [x] New documents are created from the explorer and opened as tabs.
- [x] All workspace files remain searchable and contribute to relationships.
- [x] Right-panel delete removes the file.
- [x] Changing the Plaza workspace resets the open tabs.

## Status

done

# REQ-20 — Open tabs are files; + opens existing working-directory files

> The picker UI and its standalone new-file input were superseded by
> [REQ-24](REQ-24.md): **+** opens a chat-session-style workspace file
> explorer, and documents are created from that explorer. The open-tabs file
> model and tab-close behavior below remain current. Since
> [REQ-25](REQ-25.md), the working directory is the Plaza workspace inherited
> from Plaza settings.

## Summary

Make the document tab bar represent **open files**, not every file in the
working directory. The **×** on a tab closes the tab while keeping its `.md`
file; the **+** button opens a picker of existing `.md` files in the working
directory and opens the chosen one as a tab. File deletion stays in the
right-side document panel.

## Motivation

The old tab bar listed every file and its **×** deleted the file. Users expect
closing a tab to keep the file so it can be reopened later. Files also remain
available for search, metadata, and relationships even while not open.

## Behaviour

- `workspace.documents` mirrors all `.md` files in the working directory;
  `workspace.documentOrder` lists the open tabs in display order.
- On workspace load, open tabs come from the record's `documentOrder` (filtered
  to files that still exist). A new tab starts with no open files until the
  user opens or creates one.
- **+** opens a dialog listing all files in the working directory, with a
  filter field. Already-open files are marked; selecting any file makes it the
  active tab (closed files are appended to the open tabs).
- The **+** button is rendered after all document tabs, at the right end of the
  tab row.
- **×** on a tab removes it from the open tabs and selects a neighbor; the
  file is not deleted.
- **New file** creates the `.md` file and opens it as a tab.
- **Delete document** in the right-side panel (two-step confirmation) is the
  only path that deletes a file from the working directory.
- Links to closed files open them (and add the tab); all working-directory
  files remain part of search, relationships, and the Host transform.
- Switching the working directory closes the current tabs (the new directory
  starts with no open files).

## Design notes / constraints

- `closeDocument()` removes an id from `documentOrder` and repairs the active
  id without touching `documents`.
- `activateDocument()` appends a closed file to `documentOrder` before making
  it active.
- `buildRelationships()` iterates all `documents` (open tabs first, then
  closed files), so closed files still contribute edges and backlinks.
- The picker is an in-app dialog over `workspace.documents`; it does not read
  browser-local files or add files from outside the working directory.

## Acceptance criteria

- [x] Tab × closes the tab and keeps the file.
- [x] + opens an in-app picker of existing `.md` files in the working directory.
- [x] Choosing a closed file opens it as a tab.
- [x] All files remain searchable and contribute to relationships.
- [x] Right-panel delete removes the file.
- [x] Switching working directory starts with no open tabs.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

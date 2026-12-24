# REQ-24 — Workspace file explorer from the tab-row +

> Since [REQ-25](REQ-25.md), the explorer's workspace is inherited from Plaza
> settings and the view has no working-directory field; the
> `workspace.workingDirectory` wording below is historical.

## Summary

Remove the new-file input/button from the document tab row. The **+** button
opens a chat-session-style **workspace file explorer** for the Ontology
Documents working directory, where an existing Markdown document can be
opened or a new one created.

## Motivation

The tab row had a separate **New file name** input and **New file** button at
its left, plus a + button that only opened the existing-file picker. The
picker was a plain modal list that did not match the rest of the Web GUI.
File manipulation belongs in one explorer, and that explorer should match the
chat-session **Workspace files** view so the two file surfaces feel the same.

## Behaviour

- The document tab row contains only the open-document tabs and the **+**
  button at its right end. There is no new-file input or **New file** button in
  the tab row.
- **+** opens a modal workspace file explorer for the current
  `workspace.workingDirectory`:
  - the header shows the working-directory path, with the directory portion
    subdued and the final folder name in primary ink; a **New document**
    control and a close control sit on its right;
  - below the header is a search field that filters filenames and highlights
    matching ranges;
  - the working directory's `.md` files are shown as chat-session Files tree
    rows: 16px Markdown file glyph, natural numeric name order, 5px/10px row
    insets, `--dsw-radius-md`, hover/current fills, and ellipsis on long names;
  - files that are already open carry the **Open** marker; the active document
    row is highlighted as current;
  - choosing any file opens it as a tab (a closed file is appended to
    `documentOrder`) and closes the explorer;
  - **New document** reveals an inline name row. **Create** (or Enter) creates
    the document through `addDocument`, assigns a Plaza Card id via
    `plaza.cards.createId()`, opens the new tab, and closes the explorer.
    Empty/invalid names and duplicate ids are reported inline; Escape cancels
    the create row before closing the explorer;
  - no files and no filter matches each show a note instead of an empty list.
- The explorer operates on `workspace.documents` for the configured working
  directory. It does not read browser-local uploads and does not recurse into
  subdirectories (the Host working-directory model is flat `.md` files).

## Design notes / constraints

- Styling and interaction logic are copied from the chat-session Files view in
  the DSH checkout (`packages/client/ui-sidebar-files/src/client/FileTree`,
  `FilesBody`, and their CSS), without importing Harness Client packages. Keep
  the same DSH tokens: `--dsw-radius-md`, `--dsw-alias-interactive-bg-hover`,
  `--dsw-alias-interactive-bg-active`, `--dsw-alias-border-l3/l4`, and
  `--dsw-alias-state-business-primary`.
- Product icons use the document icon sprite with the same symbol ids
  (`dsw-icon-plus-outline-regular`, `dsw-icon-search-outline-regular`,
  `dsw-icon-close-outline-regular`). The Markdown file glyph is copied from
  `ui-primitives` `FileTypeIcon` so its 16px appearance matches the Files tree.
- The explorer is a Plaza-canvas dialog, so its container, backdrop, and
  elevation remain KGD's modal shell. The rows, path header, search field, and
  file glyphs follow the chat-session explorer.
- Text sizes continue to use `var(--dsw-plaza-font-scale, 1)`.

## Acceptance criteria

- [x] The tab row has no new-file input or **New file** button.
- [x] **+** opens the workspace file explorer for the current working directory.
- [x] The explorer lists all `.md` files with chat-session Files tree styling.
- [x] The filter matches and highlights file names.
- [x] Selecting a file opens it as a tab and closes the explorer.
- [x] **New document** creates and opens a file, with inline validation.
- [x] Open and active files are marked.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

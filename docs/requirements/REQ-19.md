# REQ-19 — Open existing Markdown file from the tab row

> The browser-local file picker design was superseded by
> [REQ-20](REQ-20.md) (the + button now works over files in the working
> directory and tabs represent open files) and [REQ-24](REQ-24.md) (the
> picker UI is replaced by the chat-session-style workspace file explorer).

## Summary

Add a **+** button to the document tab row that opens an existing `.md` file
from the browser's file picker and adds it to the working directory as a tab.

## Motivation

Users should be able to open an existing Markdown document without typing a
new filename or manually copying it into the working directory first.

## Behaviour

- The tab row has a **+** button alongside the document tabs.
- Clicking **+** opens the browser file picker filtered to `.md` files.
- The chosen file's text is parsed as a document (frontmatter + Markdown body),
  added to the current working directory, and selected as the active tab.
- If a document with the same id already exists, the opened file gets a unique
  numeric suffix (`name-2`, `name-3`, …) instead of overwriting it.
- Non-`.md` selections show an error notice.
- The picker input is hidden; the + button is the accessible trigger.

## Design notes / constraints

- Use a hidden `<input type="file" accept=".md,text/markdown">` and
  `File.text()`; no new Host API is required beyond the existing file writes.
- Reuse `documentFromFile` and `addDocument` from `src/client.documents.js`.

## Acceptance criteria

- [x] A + button appears in the document tab row.
- [x] It opens a `.md` file picker and adds the chosen file as a tab.
- [x] Existing document names are not overwritten.
- [x] Non-Markdown files are rejected with a notice.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

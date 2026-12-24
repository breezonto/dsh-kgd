# REQ-27 — Manual document saving with Ctrl+S

## Summary

Document edits are no longer autosaved. They stay in the shared in-memory
workspace and are written to the active document's Markdown file only when the
user presses **Ctrl+S** (Cmd+S on macOS).

## Behaviour

- Editing the Markdown body or the right-panel title updates the shared
  workspace store immediately and marks that document dirty.
- A dirty document shows a dot on its tab. The dot clears only after its file is
  successfully written.
- **Ctrl+S** / **Cmd+S** saves the active document: its current frontmatter
  (including title, metadata, and card id) plus Markdown body are written back
  to the corresponding `<id>.md` file in the Plaza workspace. A **Saved**
  toast confirms the write; failures show an error and leave the tab dirty.
- Saving works from the editor and from the right-side panel. A focused title
  input is committed before its document is saved.
- There is no debounced autosave, and no save on blur, tab switch, `pagehide`,
  visibility change, or component unmount.
- Switching tabs keeps unsaved edits in the shared store. Saving one tab writes
  only that tab's file; other dirty tabs remain dirty. Reloading the page
  discards unsaved edits because files are loaded from disk.
- Tab open/close/reorder and active-tab changes persist to Plaza's tab record
  without writing document files. Creating or deleting a document, and the
  one-time missing-cardId migration, are explicit file operations and still
  write/delete their files immediately.

## Design notes / constraints

- `createWorkspaceStore` no longer has a timer, `attachPersist`, or flush-on-
  unmount. It tracks per-document saved signatures and publishes a dirty-id set
  through a separate subscription.
- Module-level `writeWorkspaceDocument` and `deleteWorkspaceDocument` helpers
  queue file operations per workspace directory. Ctrl+S calls
  `writeWorkspaceDocument` for the active document and then `store.markSaved`.
- The shortcut is captured on `keydown` (Ctrl/Meta+S, no Alt/Shift/repeat/IME
  composition), prevents the browser save dialog, and is active while the KGD
  canvas is mounted.
- `DocumentCanvas` renders the dirty dot and save/error toast; the right-side
  panel shares the same store, so its title edits participate in the same
  dirty/save flow.

## Acceptance criteria

- [x] Editing does not write the document file until Ctrl+S/Cmd+S.
- [x] Ctrl+S writes the active document's content to its corresponding file.
- [x] The dirty tab dot clears after a successful save and remains on failure.
- [x] Switching tabs preserves unsaved content without saving it.
- [x] There is no debounce, blur, pagehide, visibility, or unmount autosave.
- [x] Tab state persists separately from document content.
- [x] New/delete document and missing-cardId migration still perform their file
  operations.

## Status

done

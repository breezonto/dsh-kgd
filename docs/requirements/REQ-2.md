# REQ-2 — Ctrl+Enter entity/class search context menu

## Summary

Pressing Ctrl+Enter in the document opens a search context menu for entities
and classes; selecting a result inserts its label into the Markdown body.

## Motivation

Authors need to reference graph entities and ontology classes without typing
IRIs. Inserting the label keeps the document readable while the underlying
Markdown link preserves the reference.

## Behavior

- With the Tiptap editor focused, **Ctrl+Enter** (also Meta+Enter on macOS)
  opens a search palette near the caret.
  The toolbar **Search** button opens the same palette for mouse users.
- The palette input is focused and searches the mock graph database by label,
  alias, id, IRI, class label, superclass, and description.
- Filters: **All**, **Entities**, **Classes**.
- Results are grouped Entities then Classes. The selected row is highlighted.
- **↑/↓** move the active result, **Enter** inserts it, **Esc** closes and
  returns focus to the editor. Clicking outside closes the palette.
  The active row scrolls into view, filter clicks keep the input focused, and
  Enter during IME composition is ignored.
- Inserting a result inserts the visible label followed by a space.
  - **Entity** result: inserts `[label](dsh-doc://<id>)`. If the entity has no
    document yet, an empty document for that entity is created first (the
    current active document is not changed).
  - **Class** result: inserts `[label](dsh-class://<id>)`.
- The inserted label is selectable/editable as normal text and remains a link.
- Clicking a `dsh-doc://` link in the editor opens the target document.
  Clicking a `dsh-class://` link is prevented (it is a class reference, not a
  navigation target yet).

## Design notes / constraints

- Plaza's page-level Ctrl+Enter toggles the chat overlay, but it ignores events
  whose target is a `[contenteditable]`, input, textarea, select, or open
  menu/dialog. The editor adds a capture listener on its own DOM and
  additionally calls `preventDefault()` / `stopPropagation()`.
- The palette is `position: fixed`, clamped to the viewport, and anchored to
  `editor.view.coordsAtPos(selection.from)`.
- Focusing the palette input does not destroy the ProseMirror selection; the
  insertion runs through `editor.chain().focus().insertContent(...)`.
- Result limitation is 40 rows per query. Blank queries show the first results
  with entities first.
- Link insertion uses the `link` mark with a custom protocol. Link rendering is
  handled by StarterKit's Link extension; Markdown serialization by
  `@tiptap/markdown`.

## Acceptance criteria

- [x] Ctrl+Enter opens a search context menu in the editor.
- [x] Entities and classes can both be searched and filtered.
- [x] Selecting a result inserts its label at the caret.
- [x] Entity selections link to documents and auto-create a missing document.
- [x] Class selections create a class link and do not create a relationship.
- [x] Keyboard navigation and close behavior are implemented.
- [x] The palette is discoverable from a toolbar button as well as Ctrl+Enter.
- [x] The page-level Plaza Ctrl+Enter behavior is not triggered from the editor.
- [ ] Visual confirmation and keyboard check in the running Web GUI.

## Status

Done for implementation and pure/Tiptap-config tests; live GUI interaction
remains to be visually verified.

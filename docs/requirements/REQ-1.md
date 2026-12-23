# REQ-1 — Tiptap Markdown editor and document model

> Entity binding moved from the in-code mock graph to working-directory
> Markdown files with frontmatter in [REQ-16](REQ-16.md).

## Summary

Each Plaza tab holds a workspace of Markdown documents; every document is bound
to one entity and its body is edited with Tiptap and stored as Markdown.

## Motivation

The original requirement selects **Tiptap** as the editor and states that each
document represents an entity, with metadata specifying the entity and the text
content in the Markdown body.

## Behavior

- A workspace is stored as one Plaza record:
  `{ schemaVersion, workspaceId, documents, documentOrder, activeDocumentId }`.
- A document is:
  `{ id, entityId, title, markdown, createdAt, updatedAt }`.
  - `id` equals `entityId`; one document per entity.
  - `entityId` is the metadata binding to the mock graph database.
  - `title` defaults to the entity label and can be renamed.
  - `markdown` is the body.
- A new tab is seeded with Markdown documents for the core mock entities. A new
  document can be created for any mock entity through the left sidebar's
  entity picker.
- The canvas shows a left document sidebar (vertical document tabs + entity
  picker), a vertical formatting toolbar immediately left of the editor, and
  the Tiptap body. (The active document's title, entity, and IRI are shown in
  the right panel.)
- The right panel shows the title field, entity label, IRI, classes, document
  id, updated timestamp, Markdown source, and workspace/graph stats.
- Tiptap parses the Markdown body on document open and serializes it with
  `editor.getMarkdown()` on every update. The workspace is persisted through
  Plaza's `onChange` with a 350 ms debounce.
- Leaving and re-entering the view restores the workspace, active document,
  titles, and Markdown bodies.

## Design notes / constraints

- Tiptap modules are loaded in `src/client.js` from pinned esm.sh ESM URLs
  (`@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/markdown`, all `3.35.3`).
- `src/client.editor.js` configures StarterKit's Link extension and returns the
  extension list; it is pure and covered by Node tests.
- The editor supports the StarterKit Markdown subset (headings H1–H3,
  paragraphs, emphasis, lists, blockquotes, code, horizontal rules, links).
  Tables, images, task lists, and raw HTML are not preserved yet.
- One document per entity avoids ambiguity for document-reference targets.
- A document's entity binding is not edited in the UI (a document is created
  for an entity); rebinding would require reassigning its id and references.
- Plaza renders the canvas and the right editor as siblings, so both connect
  to one module-level store keyed by `workspaceId`. Only the canvas (keyed per
  tab) attaches the persister; the editor panel shares updates but does not
  write a tab's record after switching tabs.
- A local `KgdRenderBoundary` catches render failures and logs `dsh-kgd:` lines.

## Acceptance criteria

- [x] Tiptap is the editor implementation.
- [x] Documents serialize to and parse from Markdown.
- [x] Documents carry entity metadata and a Markdown body.
- [x] New documents can be created from entities.
- [x] Document title and body persist through Plaza.
- [x] A tab is seeded with useful initial documents.
- [x] The right panel exposes the document metadata.
- [ ] Visual confirmation in the running Web GUI.

## Status

Done for implementation and Node tests; live GUI visual verification is still
required.

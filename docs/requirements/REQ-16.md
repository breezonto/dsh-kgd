# REQ-16 — File-backed documents and the Host file API

## Summary

Documents are plain Markdown files in the Plaza workspace. Each file is one
entity document and is created, read, updated, and deleted through KGD's Host
file API.

## Behaviour

- One `<id>.md` file per document/entity at the workspace root; there are no
  subdirectories.
- Frontmatter carries JSON-literal metadata (`label`, `iri`, `aliases`,
  `classes`, `description`, `cardId`, timestamps). The Tiptap body is the
  Markdown body without frontmatter.
- `workspace.documents` mirrors every `.md` file in the workspace;
  `workspace.documentOrder` lists only the open tabs.
- The Host serves `GET /api/kgd/directory`, `PUT /api/kgd/file`, and
  `DELETE /api/kgd/file`; routes stay authenticated.
- KGD does not own a workspace path. The Host resolves the workspace through
  `ctx.plaza.getWorkspace()` when no explicit directory is supplied, and the
  client uses the `workspace` prop from Plaza.
- Missing `dsh-doc://` targets are reported rather than created from a
  hard-coded entity list.
- The built-in ontology classes remain in `src/client.graph.js`; entities are
  derived from file frontmatter.

## Design notes / constraints

- The canvas owns Ctrl+S file saves and explicit create/delete writes; the
  right-side editor panel uses `persist: false` and shares the same store.
- Tab order/active changes and successful saves update the Plaza tab record;
  content edits alone do not write files (REQ-27).
- The workspace record keeps `documentOrder`, `activeDocumentId`, and
  `workspaceId`; the last value tells KGD whether saved tab order belongs to
  the current workspace.
- Frontmatter parsing/serialization and workspace operations live in the pure
  `src/client.documents.js` chunk.

## Acceptance criteria

- [x] Documents are flat `.md` files in the Plaza workspace with frontmatter.
- [x] The Host file API lists, writes, and deletes Markdown files.
- [x] Entity metadata and search come from file frontmatter.
- [x] KGD has no private workspace directory or working-directory setting.
- [x] Ontology classes remain available alongside file-derived entities.

## Status

done

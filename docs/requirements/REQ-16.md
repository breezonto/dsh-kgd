# REQ-16 — File-backed working-directory documents

> The tab model and new-file flow here were superseded by
> [REQ-20](REQ-20.md) (tabs represent open files; closing keeps the file) and
> [REQ-24](REQ-24.md) (documents are opened/created from the **+** workspace
> file explorer, not a tab-row new-file input). The configurable working
> directory is now inherited from Plaza settings ([REQ-25](REQ-25.md)).

## Summary

Replace the hard-coded mock entity picker and its "Open or create" flow with a
configurable working directory of Markdown files. Each file is one entity
document; files are created, read, updated, and deleted through the Host file
API. Move the former mock entities into the default working directory as
Markdown files.

## Motivation

Entities such as "Ada Lovelace" were hard-coded in the client graph chunk, and
the "Document for entity" picker could only open or create documents for that
fixed list. Documents should behave like normal Markdown files in a directory.

## Behaviour

- The "Document for entity" label and entity picker are removed from the tab
  row. The row has a new-file input + **New file** button and the document
  tabs.
- The right-side panel contains a **Working directory** section with an
  absolute path input and **Apply** button. The default is the plugin's
  `documents/` directory.
- The default working directory contains one Markdown file per former mock
  entity (14 files), with the former entity metadata in frontmatter and the
  former document bodies as the Markdown body.
- Creating a file adds a tab; editing/renaming updates the file; closing a tab
  deletes the file. Tab order and active file are kept in the Plaza record.
- Entities for Ctrl+Enter search and the right-side metadata panel are derived
  from the file frontmatter; the built-in ontology classes remain available
  for class search.
- Missing `dsh-doc://` targets are reported as missing rather than creating a
  document for a hard-coded entity.

## Design notes / constraints

- Host `index.js` adds a `webServer` prefix route `/api/kgd`:
  - `GET /api/kgd/directory?path=…` lists `.md` files and their contents.
  - `PUT /api/kgd/file` writes/creates a file.
  - `DELETE /api/kgd/file?directory=…&name=…` deletes a file.
- The client store's persister computes file diffs and writes/deletes only
  changed files; the Plaza record mirrors the workspace for the Host transform
  and stores `workingDirectory`, `documentOrder`, and `activeDocumentId`.
- File frontmatter is YAML-like with JSON-literal values (`label`, `iri`,
  `aliases`, `classes`, `description`, timestamps); the editor body excludes
  frontmatter.

## Acceptance criteria

- [x] "Document for entity" label and hard-coded entity picker are removed.
- [x] A working directory can be specified and applied from the right panel.
- [x] Markdown files in the directory are listed as document tabs.
- [x] New file creates a file; edits save; tab close deletes the file.
- [x] Former mock entities exist as files in the default working directory.
- [x] Search/metadata are derived from files; classes remain searchable.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

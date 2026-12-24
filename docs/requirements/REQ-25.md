# REQ-25 — Inherit the Plaza workspace

## Summary

KGD no longer owns a working-directory setting. It uses the workspace configured
at the Plaza level and receives it through Plaza's provider context.

## Motivation

The workspace belongs to the Plaza project, not to one data view. A single
workspace lets KGD documents, Workbench card configurations, and KGV
configuration files live together and prevents per-tab staleness.

## Behaviour

- The right-side panel no longer has a **Working directory** field or Apply
  button. `doc.workingDirectory` is no longer part of the workspace model or
  the persisted tab record.
- `DocumentCanvas` and `DocumentEditorPanel` read the `workspace` prop passed
  by Plaza and pass it to `/api/kgd` file requests.
- With no directory in a request, the Host `/api/kgd` route resolves the
  workspace through `ctx.plaza.getWorkspace()`.
- The KGD + explorer shows the inherited workspace path and lists the `.md`
  files at its root.
- The tab record keeps `workspaceId` only to decide whether saved
  `documentOrder` belongs to the current workspace. Switching the Plaza
  workspace closes the previous workspace's tabs and loads the new files.
- The plugin no longer ships a private `documents/` directory. Its sample
  documents live at the root of the shared example workspace.

## Design notes / constraints

- KGD still uses its own Host file route `/api/kgd` for listing/writing/deleting
  Markdown, but that route now inherits the path from Plaza. KGD does not own a
  workspace.
- A document is still one flat `<id>.md` file at the workspace root. Other
  workspace files (card configurations, graph configurations, and other
  non-Markdown files) are ignored by the document loader. Raw card images,
  PDFs, and RDF sources can live outside the workspace.

## Acceptance criteria

- [x] KGD has no working-directory control or persisted working directory.
- [x] The canvas and editor use Plaza's `workspace` prop.
- [x] The Host route falls back to `ctx.plaza.getWorkspace()`.
- [x] Changing the Plaza workspace reloads KGD from the new workspace.
- [x] Sample documents moved into the shared example workspace.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

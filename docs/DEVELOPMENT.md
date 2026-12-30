# dsh-kgd — Development Guide

## Requirements

- DeepSeek Harness `0.4.1-alpha.1` (manifest range `^0.4.1-alpha.1`).
- `dsh-plaza` installed and enabled.
- A running DSH profile with the Web GUI.
- Browser internet access for Tiptap 3.35.3 (`@tiptap/core`,
  `@tiptap/starter-kit`, `@tiptap/markdown`) from esm.sh.
- No runtime build step.

## File layout

| File | Purpose |
|---|---|
| `index.js` | Host half: `kgd` Plaza provider + `kgdTransform` + `/api/kgd` file API. |
| `src/client.js` | Browser entry: file-backed store, views, Tiptap loader, search palette, registration. |
| `src/client.graph.js` | Pure chunk: built-in ontology classes + graph-database factory/search. |
| `src/client.documents.js` | Pure chunk: document model, Markdown frontmatter/file helpers, references/relationships. |
| `src/client.editor.js` | Pure chunk: Tiptap extension config + reference insertion. |
| `cordis.patch.yml` | Loader patch inserting `kgd`. |
| `package.json` | Manifest (`dsh.bundle.patch`, `dsh.client.inject`, exports, engines). |
| `locale/*.json` | Plugin Manager display metadata. |
| `icon.svg` | Panel icon. |
| `test/` | Node test harness + tests. |
| `docs/` | Architecture, development guide, requirements. |

## Install (local bundle)

1. Install **dsh-plaza** first.
2. `plugin_manager` `install_bundle` with this directory as the target, then
   enable the `include:kgd` row if necessary — or **Settings → Plugins → Add
   plugin**.

## Debug loop

1. Edit a file.
2. Re-compose: `plugin_manager` `set_plugin` with `target: 'include:kgd'`,
   `enabled: true`. The result's `application` field decides whether it is
   live. Toggle `false` then `true` to force a client bundle re-read when
   needed.
3. If you changed only a `client.*.js` chunk, also touch `src/client.js` (e.g.
   edit a comment). Package-local chunks are cache-busted by the entry rev, not
   their own mtime.
4. Hard-refresh the page, click **Open Plaza**, open **+ → Ontology
   Documents**, and watch the browser console for `dsh-kgd:` error lines.

## Testing

```sh
cd test && node --test
```

- `test/harness/load-chunk.mjs` evaluates a chunk's
  `window.__ModuleLoader__.load` registration in the current realm and
  materializes its factory with a strict `require` stub.
- `graph.test.mjs` — entities built from the default files, classes,
  hierarchy, ranked search, custom data.
- `documents.test.mjs` — example-workspace files, frontmatter/file
  round-trip, normalization, reference extraction, relationship graph (example
  workspace data = 29 document relationships), unresolved/self references,
  ensure/open, rename/update/delete, addDocument, reorder.
- `editor.test.mjs` — StarterKit/Link/Markdown configuration, insertion
  content, href encoding, error handling.
- `entry.test.mjs` — Host transform/provider/file API, and Client
  `plazaClient.register` call (using a fake React + Plaza).

No browser render test is included. Verify the live view in the Web GUI.

## Manual test checklist

1. From the chat browser tab, click **Open Plaza**, then click **+** and choose
   **Ontology Documents**. The document tab row above the editor shows the open
   document tabs and a **+** button; there is no new-file input. Tabs show only
   filenames, and no **Document for entity** label or picker is present.
   Use **+** to open the workspace file explorer and open any of the 14 example
   workspace Markdown files.
2. Open the right-side editor panel. It has no **Working directory** field; KGD
   inherits the workspace from **Plaza settings**. Change the Plaza workspace
   to a different directory (for example a temporary folder containing `.md`
   files) and confirm the view reloads the new workspace and its tabs close;
   restore the example workspace again.
   Confirm the editor panel and its collapsed rail start below the document
   tab row and do not cover the tabs or **+**. Confirm the panel order is
   **Metadata → Relationships & properties** and both collapse/expand.
3. Click another document tab. Its bound entity metadata, title, and Markdown
   body change (metadata comes from the file frontmatter and is shown in the
   right-side editor panel; the file also has a `CD...` Card ID in frontmatter).
4. Click **New document** in the explorer header, enter a name, and click
   **Create**. Confirm a new `<name>.md` appears in the workspace and a tab
   is added and selected. Editing marks the tab unsaved; **Ctrl+S** writes the
   frontmatter + body back to the file. Confirm invalid or duplicate names show
   the inline explorer error.
   Click the **+** button at the right end of the tab row, choose a closed
   `.md` file from the workspace, and confirm it opens as the selected
   tab. Open files carry the **Open** marker; the active file is highlighted.
   The explorer rows, header path, file glyphs, and filter field should match
   the chat-session workspace Files explorer's styling.
5. Press **Ctrl+Enter** in the editor. Plaza's shared search palette opens;
   type `person` and confirm the `Person` class and KGD document Cards such as
   Ada Lovelace appear. If a Workbench or KGV tab has data loaded, confirm its
   Cards/entities also appear (Cards filter).
6. Use ↑/↓ and Enter. The selected result is adapted: a KGD document Card
   inserts `dsh-doc://`, a Workbench Card inserts `dsh-card://`, a KGV entity
   inserts `dsh-entity://`, and a class inserts `dsh-class://`. Clicking a
   KGD document link opens its file; missing card/entity targets show a notice.
7. Insert a `dsh-class://` class label. It appears as a label but does not add a
   legacy document relationship; confirm it appears in the Card relationships
   list in the panel and the class/ontology note remains visible.
8. Change the document title. Blur/Enter commits it in the right-side metadata
   panel and marks the tab unsaved. Press **Ctrl+S**; the file frontmatter's
   `label` changes and the tab dot clears.
9. Drag a document tab left/right to reorder it; reload and confirm the order
   persists. Click a tab's `×` to close it and confirm the file remains in the
   workspace and can be reopened with **+**; the active document moves
   to a neighbor.
10. Delete a document from the editor panel (two-step confirmation). Its `.md`
    file is removed; links to it become unresolved where applicable.
11. Reload the page and re-enter the tab. Saved files, tab order, and active
    file are restored; external edits to files are read on page reload. The
    workspace comes from Plaza settings, not from KGD.
12. Edit tab A, wait past any autosave interval, and confirm its file is
    unchanged. Switch to tab B, edit it, and press **Ctrl+S**; only tab B's
    file is written. Switch back to tab A, press **Ctrl+S**, and confirm its
    file now has the edit. There is no debounce, pagehide, or unmount save.
13. Edit tab A and reload without saving. Confirm the unsaved edit is gone
    (the file still has its last saved content).

## Adding or swapping data

- **Entities:** add/edit/remove Markdown files in the Plaza workspace root.
  Frontmatter supplies `label`, `iri`,
  `aliases`, `classes`, `description`, and a Plaza-generated `cardId`; the body
  is the document Markdown. KGD registers the resulting Cards and classes in
  `plaza.shared`.
  Update test totals if the default file count changes.
- **Ontology classes:** edit `MOCK_CLASSES` in `src/client.graph.js`.
- **File API:** extend the `/api/kgd` route/helpers in `index.js` and the
  matching request helpers in `src/client.js`; keep file names flat and
  directory paths bounded. Add coverage to `test/entry.test.mjs`.
- **Real graph database:** implement the same interface as
  `createMockGraphDatabase()` or adapt `loadDomain()` in `src/client.js`.
  Keep `getEntity`, `entityClasses`, `listClasses`, and `stats` working; the
  search palette now searches Plaza's shared context and KGD adapts the result
  kinds.
- **New document operation:** add a pure function to
  `src/client.documents.js`, test it, then call it from a handler.
- **New Tiptap extension:** load it from a pinned CDN URL in `src/client.js`,
  pass it into `buildExtensions()` in `src/client.editor.js`, and verify
  Markdown round-trips.
- **Reference syntax:** update `referenceHref`, `parseReferenceHref`,
  `extractReferences`, `client.editor.js`, `test/documents.test.mjs`, and the
  matching extractor in `index.js`. Protocols: `dsh-doc`, `dsh-class`,
  `dsh-card`, `dsh-entity`.

## Coding rules

- Chunks are single `window.__ModuleLoader__.load({ id, chunk, factory })`
  scripts. Pure chunks never call `require` or dynamic `import()`.
- Only `src/client.js` loads Tiptap (pinned esm.sh URLs). The editor chunk
  receives the classes.
- Register resources through `ctx.effect(...)` and return disposers.
- Use `React.createElement` (no JSX) and theme tokens in the UI; the client
  entry requires the shared `react` module.
- Keep the Host provider row; Plaza drops tabs whose provider id the Host does
  not know. Keep the `/api/kgd` file route alongside it.
- Do not implement a class/constraint model without updating the open
  class/ontology section in `requirements/REQ-0.md`; the representation is
  deliberately open.

## Useful verification facts

- `plugin_manager` `list_bundles` → `@local/dsh-kgd` enabled.
- `cordis_inspect` (Host) `Config.listConfigs` `{ name: '@local/dsh-kgd' }`
  shows the `include:kgd` row (its status is `absent` because the plugin
  declares no Config schema).
- The view is registered through `plazaClient`, not a slot; verify by opening
  Plaza and looking for **Ontology Documents** in the `+` menu.
- CDN probes (should return `200` with a JavaScript content type):
  - `https://esm.sh/@tiptap/core@3.35.3`
  - `https://esm.sh/@tiptap/starter-kit@3.35.3`
  - `https://esm.sh/@tiptap/markdown@3.35.3`
- Sample Plaza workspace: `assets/plaza-example-workspace` (14 `.md` files at
  its root).
- Unauthenticated `curl http://127.0.0.1:3080/api/kgd/directory` returns 401
  (route exists, auth required).

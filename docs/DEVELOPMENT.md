# dsh-kgd — Development Guide

## Requirements

- DeepSeek Harness `0.3.0-rc.2` (manifest range `^0.3.0-rc.2`).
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
| `documents/` | Default working directory with one `.md` file per former mock entity. |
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
4. Hard-refresh the page, open **Plaza → Ontology Documents**, and watch the
   browser console for `dsh-kgd:` error lines.

## Testing

```sh
cd test && node --test
```

- `test/harness/load-chunk.mjs` evaluates a chunk's
  `window.__ModuleLoader__.load` registration in the current realm and
  materializes its factory with a strict `require` stub.
- `graph.test.mjs` — entities built from the default files, classes,
  hierarchy, ranked search, custom data.
- `documents.test.mjs` — default working-directory files, frontmatter/file
  round-trip, normalization, reference extraction, relationship graph (default
  data = 29 document relationships), unresolved/self references,
  ensure/open, rename/update/delete, addDocument, reorder.
- `editor.test.mjs` — StarterKit/Link/Markdown configuration, insertion
  content, href encoding, error handling.
- `entry.test.mjs` — Host transform/provider/file API, and Client
  `plazaClient.register` call (using a fake React + Plaza).

No browser render test is included. Verify the live view in the Web GUI.

## Manual test checklist

1. Open **Plaza → + → Ontology Documents**. The row above the editor shows a
   **New file name** input, a **New file** button, a **+** button, and the open
   document tabs. Tabs show only filenames, and no **Document for entity**
   label or picker is present. Use **+** to open any of the 14 default
   `documents/` files.
2. Open the right-side editor panel. Its **Working directory** field shows the
   plugin's absolute `documents/` path. Apply a different existing directory
   (for example a temporary folder containing `.md` files) and confirm the
   working directory's files are listed by the **+** picker (switching
   directories closes the current tabs); apply the default path again.
   Confirm the right panel and its collapsed rail start below the document
   tabs bar and do not cover the tabs or **+**.
3. Click another document tab. Its bound entity metadata, title, and Markdown
   body change (metadata comes from the file frontmatter and is shown in the
   right panel).
4. Enter a name in **New file name** and click **New file**. Confirm a new
   `<name>.md` appears in the working directory, a tab is added and selected,
   and editing it saves the frontmatter + body back to the file.
   Click the **+** button at the right end of the tab row, choose a closed `.md` file from the
   working directory, and confirm it opens as the selected tab. Open files are
   marked in the picker.
5. Press **Ctrl+Enter** in the editor. A search palette appears near the caret;
   type `person` and confirm the `Person` class and file-backed entities such
   as Ada Lovelace appear.
6. Use ↑/↓ and Enter. The selected entity/class label is inserted as a link
   followed by a space. Clicking an entity link opens its file; a link to a
   missing file shows the missing-link notice.
7. Insert a `dsh-class://` class label. It appears as a label but does not add a
   relationship in the panel; the class/ontology note remains visible.
8. Change the document title. Blur/Enter commits it; the document tab row and
   right-side metadata panel update, and the file frontmatter's `label` changes.
9. Drag a document tab left/right to reorder it; reload and confirm the order
   persists. Click a tab's `×` to close it and confirm the file remains in the
   working directory and can be reopened with **+**; the active document moves
   to a neighbor.
10. Delete a document from the right panel (two-step confirmation). Its `.md`
    file is removed; links to it become unresolved where applicable.
11. Reload the page and re-enter the tab. Files, edits, tab order, active file,
    and the working directory are restored; external edits to files are read on
    page reload.
12. Edit tab A and switch to tab B within the debounce window. Reload and
    confirm tab A's file has the final edit and tab B's file was not overwritten.

## Adding or swapping data

- **Entities:** add/edit/remove Markdown files in `documents/` (or the user's
  configured working directory). Frontmatter supplies `label`, `iri`,
  `aliases`, `classes`, and `description`; the body is the document Markdown.
  Update test totals if the default file count changes.
- **Ontology classes:** edit `MOCK_CLASSES` in `src/client.graph.js`.
- **File API:** extend the `/api/kgd` route/helpers in `index.js` and the
  matching request helpers in `src/client.js`; keep file names flat and
  directory paths bounded. Add coverage to `test/entry.test.mjs`.
- **Real graph database:** implement the same interface as
  `createMockGraphDatabase()` or adapt `loadDomain()` in `src/client.js`.
  Keep search results shaped `{ kind, id, label, iri, description, … }` so the
  palette and insertion code keep working.
- **New document operation:** add a pure function to
  `src/client.documents.js`, test it, then call it from a handler.
- **New Tiptap extension:** load it from a pinned CDN URL in `src/client.js`,
  pass it into `buildExtensions()` in `src/client.editor.js`, and verify
  Markdown round-trips.
- **Reference syntax:** update `referenceHref`, `parseReferenceHref`,
  `extractReferences`, `test/documents.test.mjs`, and the matching extractor
  in `index.js`.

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
- Do not implement a class/constraint model without updating REQ-5; the
  representation is deliberately open.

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
- Default working directory: this plugin's `documents/` folder (14 `.md` files).
- Unauthenticated `curl http://127.0.0.1:3080/api/kgd/directory` returns 401
  (route exists, auth required).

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
| `index.js` | Host half: `kgd` Plaza provider + `kgdTransform`. |
| `src/client.js` | Browser entry: store, views, Tiptap loader, search palette, registration. |
| `src/client.graph.js` | Pure chunk: mock graph database, search, seed documents. |
| `src/client.documents.js` | Pure chunk: document model + references/relationships. |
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
4. Hard-refresh the page, open **Plaza → Ontology Documents**, and watch the
   browser console for `dsh-kgd:` error lines.

## Testing

```sh
cd test && node --test
```

- `test/harness/load-chunk.mjs` evaluates a chunk's
  `window.__ModuleLoader__.load` registration in the current realm and
  materializes its factory with a strict `require` stub.
- `graph.test.mjs` — entities/classes, hierarchy, ranked search, custom data.
- `documents.test.mjs` — seeding, normalization, reference extraction,
  relationship graph (seed data = 29 document relationships), unresolved/self
  references, ensure/open, rename/update/delete.
- `editor.test.mjs` — StarterKit/Link/Markdown configuration, insertion
  content, href encoding, error handling.
- `entry.test.mjs` — Host transform/provider registration and Client
  `plazaClient.register` call (using a fake React + Plaza).

No browser render test is included. Verify the live view in the Web GUI.

## Manual test checklist

1. Open **Plaza → + → Ontology Documents**. The tab appears, the row above the
   editor shows the seed documents, and **Knowledge graph** opens. Document
   tabs sit on the same row as **Document for entity** and **Open or create**,
   with the picker/button to the left of the tabs.
2. Click another document tab in the row above the editor. Its bound entity
   metadata, title, and Markdown body change (the metadata is in the right
   panel). Tabs show only the document title.
3. Press **Ctrl+Enter** in the editor. A search palette appears near the caret;
   type `person` and confirm both the `Person` class and the person entities
   (for example Ada Lovelace) appear.
   Also check that the toolbar **Search** button in the right-side editor panel
   opens the same palette.
4. Use ↑/↓ and Enter. The selected entity/class label is inserted at the
   caret as a link followed by a space. The label is visible; clicking an
   entity link opens its document.
5. Select **Ada Lovelace** when offered. A document for Ada Lovelace is
   created (if absent), a `dsh-doc://` link is inserted, and the new document
   appears as a tab above the editor.
6. Open the right-side editor panel. It shows the bound entity/IRI/classes,
   References and Backlinks, and the Markdown source. The counts update after
   inserting links. Collapse it with the Plaza header editor toggle and reopen
   it from the collapsed right-edge **Editor** rail; confirm the header toggle
   mirrors the same state.
7. Insert a `dsh-class://` class label. It appears as a label but does not add a
   relationship in the panel; the class/ontology note remains visible.
8. Change the document title. Blur/Enter commits it; the document tab row and
   right-side metadata panel update. Leave and return to the tab; title and
   body persist.
9. Create a document for `Charles Babbage` with the **Document for entity**
   picker, insert a link to Ada Lovelace, and confirm both directions appear
   in Ada's panel (backlink) and Charles's panel (reference).
   Drag the Charles tab left/right to reorder the document tabs; reload and
   confirm the order persists. Click a tab's `×` to delete that document and
   confirm the active document advances to a neighbor.
10. Delete a document (two-step confirmation). The active document moves to the
    next one; links to it become unresolved where applicable.
11. Reload the page and re-enter the tab. The workspace, active document, and
    edits are restored from Plaza.
12. Edit tab A and switch to tab B within the debounce window. Reload and
    confirm tab A has the final edit and tab B was not overwritten (canvas-only
    persistence regression check).

## Adding or swapping data

- **Entities/classes/seed docs:** edit `MOCK_CLASSES`, `MOCK_ENTITIES`, and
  `DOCUMENT_SEEDS` in `src/client.graph.js`; update test counts where they
  assert totals.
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
- Use `React.createElement` (no JSX) and theme tokens in the UI.
- Keep the Host provider row; Plaza drops tabs whose provider id the Host does
  not know.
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
- The mock graph and seeds live in code; there is no external source to probe.

# AGENTS.md

> Shared context for AI agents working on this repository.

## What this is

**dsh-kgd** (`@local/dsh-kgd`) is a **dependent plugin of `dsh-plaza`**. It
registers an **Ontology Documents** data view: a Tiptap Markdown editor whose
documents are bound to entities from a mock graph database, with a
Ctrl+Enter entity/class search context menu and document-reference
relationships. Its document tabs (title-only, create/delete/reorder) sit in a
row above the editor, with the Document for entity / Open or create controls
to their left; its formatting toolbar is rendered inside the right-side editor
panel.

## Critical DSH constraints (do not re-learn these the hard way)

1. **A dependent plugin registers twice.** Host: `inject: ['plaza']` +
   `ctx.plaza.registerProvider({ id, label, description, transform })`. Client:
   `inject: ['plazaClient']` + `ctx.plazaClient.register({ id, label, canvas,
   editor, openable, hideConfigSave })`. Both ids are `'kgd'`.
2. **The Host must know the provider id.** Plaza's Host `sanitizeTab` validates
   tab `providerId`s against the Host provider registry; a client-only
   provider would have its tabs dropped on every state round-trip. Keep the
   Host `kgd` provider row.
3. **The client half is split into package-local chunks** under `src/`, loaded
   with `require.async('./client.<name>.js')`. Pure chunks never call `require`
   or dynamic `import()`. Each chunk registers via
   `window.__ModuleLoader__.load({ id, chunk, factory })`.
4. **Chunk cache-busting follows the entry rev.** Package-local chunks are
   invalidated by the `src/client.js` entry rev, not their own mtime. After
   editing a `client.*.js` chunk, touch `src/client.js` (e.g. a comment) and
   recompose, otherwise the old cached chunk may be served.
5. **Tiptap is loaded only from `src/client.js`** with dynamic `import()` of
   pinned esm.sh ESM URLs. esm.sh canonicalizes the Tiptap/ProseMirror package
   graph to one module per version; jsDelivr `+esm` split `prosemirror-state`
   across versions and raised `Adding different instances of a keyed plugin
   (plugin$)`. `client.editor.js` receives the classes and stays
   pure/testable. Do not add a runtime bundler or npm React dependency.
6. **One workspace store is shared by canvas and editor, but only the canvas
   persists it.** Plaza renders the canvas and the right-side editor as
   siblings. They connect to the same module-level store keyed by
   `record.workspaceId`; changes are debounced (350 ms) and flushed on unmount
   via `store.attachPersist`. The canvas is keyed per tab and owns the
   persister; the right-side editor panel is **not** keyed across tab switches,
   so it must pass `persist: false`. Otherwise its `onChange` ref can advance to
   the next tab while the previous tab's store is still dirty, writing the old
   workspace into the new tab's record.
7. **Reference semantics are protocol-based.** `dsh-doc://<entity-id>` links
   are document references and create relationships; `dsh-class://<class-id>`
   links are class labels and do not. Code fences and inline code are ignored
   when extracting references.
8. **A document is keyed by its entity id** (`doc.id === doc.entityId`); one
   document per entity. Selecting an entity without a document auto-creates one
   without changing the active document; clicking a link or using the entity
   picker creates and activates it.
9. **Geometry/path names are not invented.** The provider has no Host routes,
   no tools, and no custom slots. It only uses Plaza's provider contract.
10. **Class/ontology-level constraints are unresolved.** Do not invent an
    enforcement model; record proposals in `docs/requirements/REQ-5.md`.
11. **The formatting toolbar is portaled into the right-side editor panel.**
    `DocumentEditor` owns the Tiptap instance and toolbar, but renders the
    toolbar through `react-dom` into a host rendered by `DocumentEditorPanel`
    (the same module-level node-host pattern Plaza uses). Keep the Portal
    target in the right panel; do not move the toolbar back into the canvas.

## Where things live

| File | Purpose |
|---|---|
| `index.js` | Host half: registers the `kgd` Plaza provider + `kgdTransform` corpora summary. |
| `src/client.js` | Browser entry: React canvas/editor, workspace store, Tiptap CDN loader, search palette, registration. |
| `src/client.graph.js` | Chunk: mock graph database + classes/entities/aliases + ranked search + seed documents. |
| `src/client.documents.js` | Chunk: document model, Markdown reference extraction, relationship graph, workspace operations. |
| `src/client.editor.js` | Chunk: Tiptap extension configuration and ProseMirror reference-insertion content. |
| `src/client.js` | Also contains the search context menu, toolbar, metadata/relationship panel. |
| `test/` | Node test harness + unit/registration tests (no browser, no DSH). |
| `cordis.patch.yml` | Loader patch that inserts the `kgd` row. |
| `package.json` | Manifest (`dsh.bundle.patch`, `dsh.client.inject`, exports, engines). |
| `locale/*.json` | Display metadata (`meta.title` / `meta.description`). |
| `icon.svg` | Panel icon. |
| `docs/` | Architecture, development guide, requirements (`REQ-0`, `REQ-1`…`REQ-14`). |

## Extension cheatsheet

- **Change the mock entities/classes/seed docs:** edit the constants in
  `src/client.graph.js`, then update `test/graph.test.mjs` and
  `test/documents.test.mjs` counts where needed.
- **Change document persistence:** keep `persist: true` only on the canvas
  connection (or otherwise capture the tab's `onChange` immutably). The
  right-side editor panel updates the shared store and relies on the canvas
  persister. Page hide/visibility flush lives in the canvas.
- **Swap the graph database:** implement the same methods as
  `createMockGraphDatabase()` (or adapt `src/client.js`) and inject it from
  `loadDomain()`. Keep `getEntity`, `listEntities`, `entityClasses`, `stats`,
  and `search` if possible.
- **Add a document operation:** add a pure function to
  `src/client.documents.js`, test it, then call it from a canvas/editor handler.
- **Change what a search selection inserts:** edit
  `referenceInsertion()` in `src/client.editor.js` and its tests.
- **Change the reference syntax:** update `referenceHref`,
  `parseReferenceHref`, `extractReferences`, and the relationship tests
  together. `index.js` has a matching Host-side extractor for summaries.
- **Add a Tiptap extension:** add a pinned CDN import in `src/client.js`, pass
  the class into `buildExtensions()` in `src/client.editor.js`, and keep the
  Markdown round-trip in mind.
- **After any client change:** recompose the plugin, hard-refresh, open
  **Plaza → Ontology Documents**, and watch the console for `dsh-kgd:` errors.
- **After a chunk-only change:** touch `src/client.js` so the entry rev bumps.

## Testing

```sh
cd test && node --test
```

The pure chunks are materialized in Node by
`test/harness/load-chunk.mjs`. `entry.test.mjs` also imports the Host entry and
materializes `src/client.js` with a fake React + Plaza to verify provider
registration. Browser rendering is not available in this harness; verify that
in the running Web GUI and report what remains unverified.

# AGENTS.md

> Shared context for AI agents working on this repository.
> Use the shared vocabulary in
> [`../dsh-plaza/docs/TERMINOLOGY.md`](../dsh-plaza/docs/TERMINOLOGY.md).

## What this is

**dsh-kgd** (`@local/dsh-kgd`) is a **dependent plugin of `dsh-plaza`**. It
registers an **Ontology Documents** data view: a file-backed Tiptap Markdown
editor for Markdown files in the Plaza workspace, with a
Ctrl+Enter entity/class search context menu and document-reference
relationships. Each file is one entity document with frontmatter metadata.
Each document is also a Plaza **Card** (`CD` + numeric id in frontmatter).
Its filename-only document tabs sit in a row above the editor; the formatting
toolbar pops up near selected text. The tab row shows the currently **open**
files; **×**
closes a tab without deleting the file. **+** at the right end of the tab row
opens the workspace file explorer described below.

## Critical DSH constraints (do not re-learn these the hard way)

1. **A dependent plugin registers twice.** Host: `inject: ['plaza', 'webServer']` +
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
6. **One workspace store is shared by canvas and editor, but file writes are
   manual.** Plaza renders the canvas and the editor panel as siblings.
   They connect to the same module-level store keyed by the Plaza workspace.
   Edits update the store and mark the affected document dirty (a dot on its
   tab); only **Ctrl+S** / **Cmd+S** writes the active document's Markdown file
   through `/api/kgd`. Do not reintroduce the old 350 ms debounce, pagehide or
   visibility flush, or unmount autosave. Tab open/close/reorder and
   active-tab changes persist the Plaza tab record without touching files;
   explorer document creation, right-panel deletion, and the missing-cardId
   migration are explicit file operations that write/delete immediately. The
   canvas owns the save shortcut and its saved/error toast; the right-side
   editor panel still passes `persist: false` so only the canvas sends the
   initial record sync.
7. **Reference semantics are protocol-based.** `dsh-doc://<entity-id>` links
   are document references and create relationships; `dsh-class://<class-id>`
   links are class labels and do not. Code fences and inline code are ignored
   when extracting references.
8. **A document is one Markdown file**; `doc.id === doc.entityId === filename
   without .md`. The workspace root lists flat `.md` files. There is no
   hard-coded entity list: entities are derived from file frontmatter.
   `workspace.documents` mirrors **all** files; `workspace.documentOrder` lists
   only the open tabs. Closing a tab removes it from `documentOrder`; it never
   deletes the file. File deletion is the explicit right-panel action.
9. **The Host owns the working-directory file API.** `index.js` registers a
   `webServer` prefix route `/api/kgd` for listing a directory and writing or
   deleting `.md` files. The client uses same-origin `fetch('/api/kgd/...')`;
   routes stay authenticated (default auth required). With no explicit
   directory, the route resolves KGD's workspace from
   `ctx.plaza.getWorkspace()`; KGD does not ship or own a workspace directory.
10. **Class/ontology-level constraints are unresolved.** Do not invent an
    enforcement model; record proposals in `docs/requirements/REQ-0.md`
    under **Class and ontology constraints**.
11. **The formatting toolbar is a selection popup in the editor.**
    `DocumentEditor` owns the Tiptap instance and renders the toolbar as a
    fixed-position floating bar near a non-empty text selection while the
    editor is focused. It is not rendered in the right-side editor panel.
    Keep the toolbar tied to the editor selection and keep toolbar button
    `mousedown` prevented so acting on it does not lose the selection.
12. **Entities moved from source to files.** The sample Plaza workspace
    (`assets/plaza-example-workspace`) contains the 14 `.md` files at its root.
    KGD no longer has its own working-directory setting; the workspace comes
    from Plaza settings and is passed to both the canvas and editor as the
    `workspace` prop. Frontmatter is YAML-like with JSON-literal
    values (`label`, `iri`, `aliases`, `classes`, `description`, timestamps);
    the Tiptap body excludes frontmatter. Ontology **classes** remain built-in
    in `src/client.graph.js`; do not re-add a hard-coded entity list there.
13. **The + at the right end of the tab row opens a chat-session-style
    workspace file explorer.** The dialog lists all of `workspace.documents`
    with the chat-session Files tree's styling and logic: directory path in
    the header, a filter field with match highlighting, 16px Markdown file
    glyphs, numeric natural name order, hover/current fills, and an open
    marker. Selecting a file calls `activateDocument` to append a closed file
    to `documentOrder` and make it active. The header's **New document**
    control reveals an inline create row; creating adds a Plaza Card id through
    `plaza.cards.createId()`, calls `addDocument`, and opens the new tab.
    Invalid names and duplicates are reported inline in the explorer. There is
    no new-file input in the tab row, and file context stays tied to the Plaza
    workspace; the explorer is not a browser-local upload.

    The row/icon/search CSS is copied from the chat-session explorer
    (`ui-sidebar-files` FileTree and FilesBody) using the same DSH tokens:
    `--dsw-radius-md`, `--dsw-alias-interactive-bg-hover`,
    `--dsw-alias-interactive-bg-active`, `--dsw-alias-border-l3/l4`, and the
    global product-icon sprite (`dsw-icon-*`). The Markdown glyph is copied
    from `ui-primitives` `FileTypeIcon`. Keep the shell dialog-compatible; do
    not import Harness Client packages or re-add a tab-row new-file control.
14. **The editor panel starts below the document tab row.** Plaza's canvas
    provider contract includes `registerPanelInset`; KGD measures its
    `.dsw-kgd-nav` height with a `ResizeObserver` and reports it so Plaza's
    `dsw-plaza-editor` panel and rail do not cover the tabs bar. The panel's
    height is naturally `body height - inset` (top inset, bottom 0). Do not
    hard-code a tab-bar height. The nav also extends by Plaza's
    `--dsw-plaza-editor-rail-width` so its background and bottom border fill
    the rail gutter above the panel; keep that gutter filled when changing the
    tab-bar layout.
15. **Text scales with Plaza's font-size setting.** Every numeric px
    `font-size` and `line-height` in KGD CSS uses
    `calc(<px> * var(--dsw-plaza-font-scale, 1))`. Keep new typography on the
    same variable so Plaza's Appearance → Font size setting affects KGD.
16. **A document is a Card.** `doc.meta.cardId` is the Plaza-generated `CD...`
    id, persisted in frontmatter. Missing ids are assigned by the Canvas
    migration effect through `plaza.cards.createId()`; do not generate ids
    locally. `documentCard(doc, workspace)` produces the shared Card envelope
    (`metadata`, `relationships`, `data.markdown`) and
    `listDocumentCards(workspace)` exposes it for registration.
17. **KGD does not own the search palette.** The palette lives in Plaza.
    KGD registers its document Cards and ontology classes with
    `plaza.shared.register('kgd:<tabId>', ...)` and calls
    `plaza.search.open({ anchor, onSelect })` from Ctrl+Enter. The KGD adapter
    decides the link: own document -> `dsh-doc://`, Workbench Card ->
    `dsh-card://`, KGV entity -> `dsh-entity://`, class -> `dsh-class://`.
18. **Right-panel section order is fixed:** collapsible Metadata, then
    collapsible Relationships & properties. Keep new fields in one of those
    sections.
19. **The document editor centers beside Plaza's editor panel.** Plaza sets
    `--dsw-plaza-editor-overlap` on the canvas wrapper (zero folded, otherwise
    the open panel width minus the 34px canvas gutter). KGD uses it as
    `margin-right` on `.dsw-kgd-editor-scroll` with a 0.16s ease transition
    matching Plaza's panel slide, so the centered page moves with the panel and
    stays within the remaining width. Do not hardcode the panel width or read
    Plaza's editor DOM.

## Where things live

| File | Purpose |
|---|---|
| `index.js` | Host half: registers the `kgd` Plaza provider + `kgdTransform` and serves `/api/kgd` file CRUD for the inherited Plaza workspace. |
| `src/client.js` | Browser entry: React canvas/editor, workspace store, workspace file explorer, Tiptap CDN loader, shared-search adapter, registration. |
| `src/client.graph.js` | Chunk: built-in ontology classes + graph-database factory + ranked search (entities come from files). |
| `src/client.documents.js` | Chunk: document model, Markdown-file frontmatter parsing/serialization, reference extraction, relationship graph, workspace operations. |
| `src/client.editor.js` | Chunk: Tiptap extension configuration and ProseMirror reference-insertion content. |
| `src/client.js` | Also contains the search context menu, toolbar, metadata/relationship panel. |
| `test/` | Node test harness + unit/registration tests (no browser, no DSH). |
| `cordis.patch.yml` | Loader patch that inserts the `kgd` row. |
| `package.json` | Manifest (`dsh.bundle.patch`, `dsh.client.inject`, exports, engines). |
| `locale/*.json` | Display metadata (`meta.title` / `meta.description`). |
| `icon.svg` | Panel icon. |
| `docs/WIKI.md` | FAQ, troubleshooting, glossary. |
| `docs/` | Architecture, development guide, and the sole requirements record (`requirements/REQ-0.md`). |
| `../dsh-plaza/docs/TERMINOLOGY.md` | Shared Plaza/dependent-plugin vocabulary. |
| `../SKILL.md` | Orchestration and installation guide for the Plaza plugin family. |

## Extension cheatsheet

- **Change the entities:** add/edit/remove Markdown files at the root of the
  Plaza workspace (frontmatter supplies label, IRI, aliases, classes,
  description); update test counts in `test/documents.test.mjs` and
  `test/entry.test.mjs` where needed.
- **Change ontology classes:** edit `MOCK_CLASSES` in `src/client.graph.js`
  and update `test/graph.test.mjs`.
- **Change document persistence:** content edits update the shared store and
  dirty state; the canvas's Ctrl+S handler writes the active document with
  `writeWorkspaceDocument` and calls `store.markSaved`. Structural operations
  use `writeWorkspaceDocument`/`deleteWorkspaceDocument` immediately and
  persist the Plaza tab record through `onChange`; tab open/close/reorder only
  persist that record. Tab close uses `closeDocument` (drop from
  `documentOrder` only); actual file deletion uses `deleteDocument`. Keep
  `persist: true` on the canvas connection and `persist: false` on the editor
  panel so there is one initial record sync.
- **Change the file API:** edit the `/api/kgd` route/helpers in `index.js` and
  the matching client request helpers in `src/client.js`; keep paths scoped
  and file names flat. Cover it with the Host file API test.
- **Swap the graph database:** implement the same methods as
  `createMockGraphDatabase()` (or adapt `src/client.js`) and build it from
  workspace files; keep `getEntity`, `entityClasses`, `stats`, and `search` if
  possible.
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
- **After any client change:** recompose the plugin, hard-refresh, click
  **Open Plaza**, open **+ → Ontology Documents**, and watch the console for
  `dsh-kgd:` errors.
- **After a chunk-only change:** touch `src/client.js` so the entry rev bumps.

## Testing

```sh
cd test && node --test
```

The pure chunks are materialized in Node by
`test/harness/load-chunk.mjs`. `entry.test.mjs` also imports the Host entry and
materializes `src/client.js` with a fake React + Plaza to verify provider
registration. The document tests read `PLAZA_WORKSPACE` when set and otherwise
the shared `assets/plaza-example-workspace` directory. Browser rendering is not
available in this harness; verify that in the running Web GUI and report what
remains unverified.

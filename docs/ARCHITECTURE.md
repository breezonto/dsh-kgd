# dsh-kgd — Architecture

## Overview

dsh-kgd is a **dependent bundle of `dsh-plaza`**. The Host half registers a
provider id and a corpora transform; the browser half registers a Plaza data
view with a Tiptap Markdown editor. The domain logic is split into pure,
unit-testable package-local chunks.

```
browser                                                        Host process
┌──────────────────────────────────────────────────────────┐   ┌──────────────────────────────┐
│ src/client.js  (entry)                                   │   │ index.js                     │
│   Plaza canvas + editor panel                       │   │   plaza.registerProvider({   │
│   per-workspace store + file sync                │   │     id: 'kgd',               │
│   Tiptap CDN loader (the only dynamic import())         │   │     label, description,      │
│   Ctrl+Enter -> Plaza shared search, toolbar            │   │     transform: kgdTransform  │
│                                                          │   │   })                         │
│                                                          │   │   /api/kgd directory/file    │
│   └─ require.async('./client.graph.js')                 │   └──────────────────────────────┘
│   └─ require.async('./client.documents.js')             │
│   └─ require.async('./client.editor.js')                │
│                                                          │
│   plazaClient.register({ id:'kgd', canvas, editor })     │
└──────────────────────────────────────────────────────────┘
```

## Data flow

```
Plaza workspace (*.md files)
   │ GET /api/kgd/directory
   ▼
documentFromFile() -> workspace { workspaceId, documents, documentOrder, activeDocumentId }
   │
   ├─ document.markdown ──► @tiptap/markdown parse ──► Tiptap editor
   │        ▲                                              │
   │        └────────────── editor.getMarkdown() ◄─────────┘
   │                         │ setDocumentMarkdown (in-memory)
   │                         ▼
   │                  Ctrl+S save active file ──► PUT /api/kgd/file
   │                         └───────────────► Plaza tab record mirror (onChange)
   │
   ├─ document.markdown ──► extractReferences() ──► dsh-doc:// targets
   │                                              └─ buildRelationships()
   │                                                    ├─ edges [from,to]
   │                                                    ├─ outgoing/incoming
   │                                                    ├─ unresolved
   │                                                    └─ selfReferences
   │
   └─ frontmatter metadata ──► graph database entities ──► metadata panel
   ├─ documentCard() ──► Card { metadata, relationships, data.markdown }
   │                          └─► plaza.shared.register('kgd:<tabId>', cards, classes)
   └─ Ctrl+Enter ──► plaza.search.open({ onSelect })
                          └─ adapt result ──► insert link mark ──► editor content
```

## Module boundaries

### `index.js` — Host provider, corpora, and file API

- Declares `inject = ['plaza', 'webServer']`.
- `apply(ctx)` calls `ctx.plaza.registerProvider({ id: 'kgd', label:
  'Ontology Documents', description, transform: kgdTransform })`, registers
  the `/api/kgd` `webServer` prefix route, and registers both disposers with
  `ctx.effect`.
- The file route lists files in the workspace (`GET /api/kgd/directory`), writes
  a Markdown file (`PUT /api/kgd/file`), and deletes one
  (`DELETE /api/kgd/file`). File names are flat `.md` names; directory paths
  are absolute (or `~`-prefixed). With no explicit directory the route calls
  `ctx.plaza.getWorkspace()`; KGD does not own a workspace directory.
- `kgdTransform(record)` lists the workspace's documents and the document ids
  each one references. It strips code fences before extracting
  `dsh-doc://` links (including autolinks), ignores self-references and links
  to missing documents, and includes each document body truncated to 4000
  characters.
- The Host provider row is required beyond the Client registration because
  Plaza's Host `sanitizeTab` validates stored tab provider ids against its
  provider registry.

### `src/client.graph.js` — ontology classes and graph database

Pure data + search:

- `MOCK_CLASSES`: id, IRI, label, description, `superClassId`.
- `createMockGraphDatabase(options)` takes `options.entities`/`options.classes`
  (entities come from the workspace files) and returns:
  - `getEntity(id)`, `getClass(id)`;
  - `listEntities()`, `listClasses()`;
  - `entityClasses(id)` (direct class + ancestors);
  - `classAncestors(id)`, `classLabel(id)`;
  - `search(query, { kinds, limit })` with ranked matching over label, alias,
    id, IRI, class labels, superclass, and description;
  - `stats()`.

The editor/panel call only this interface. A real graph store can replace it
by matching the same shape.

### `src/client.documents.js` — document/files model and references

Pure functions:

- **Normalization**: `normalizeDocument`, `normalizeWorkspace` validate the
  persisted record, fill missing timestamps, and repair order/active ids.
- **File format**: `parseFrontmatter`, `documentFromFile`,
  `documentFileContent`, `documentFileName`, `normalizeDocumentFileId`
  convert between `<id>.md` files and document objects. Frontmatter values are
  JSON literals; the editor body excludes and reattaches the frontmatter.
- **Legacy seeding helper**: `seedWorkspace(db, seeds, options)` remains as a
  pure helper for tests/compatibility; the app loads its workspace from files.
- **Document operations**: `addDocument`, `createDocumentFromEntity`,
  `ensureDocument`, `activateDocument` (adds a closed file to the open tabs),
  `closeDocument` (closes the tab, keeps the file), `openOrCreateDocument`,
  `renameDocument`, `setDocumentMarkdown`, `deleteDocument`, `listDocuments`.
- **Reference extraction**: `stripCodeFences`, `extractReferences`,
  `referenceHref`, `parseReferenceHref`. Protocols: `dsh-doc`, `dsh-class`,
  `dsh-card`, `dsh-entity`.
- **Relationships**: `buildRelationships(workspace)` returns
  `{ edges, outgoing, incoming, unresolved, selfReferences }`.
  - Only `dsh-doc://` links to existing documents become edges.
  - Parallel mentions collapse to one edge per ordered pair.
  - Self-references are reported but not edges.
  - Links to ids without a document are reported as `unresolved`.
  - `dsh-class://` links are ignored for relationships.
- **Card projection**: `documentCard(doc, workspace)` returns the shared Card
  envelope (metadata, relationships, `data.markdown`);
  `listDocumentCards(workspace)` returns Cards for registration. Document,
  Card, entity, and class links are recorded as Card relationships.
- **Card identity**: `meta.cardId` is the Plaza-generated `CD` id persisted in
  frontmatter. `documentFileContent` writes it when present.

### `src/client.editor.js` — Tiptap seam

Pure configuration helper:

- `buildExtensions({ StarterKit, Markdown })` configures StarterKit's Link
  extension with protocols `dsh-doc`, `dsh-class`, `dsh-card`, and
  `dsh-entity`, disables autolink/paste,
  and returns `[StarterKit, Markdown]`.
- `referenceInsertion(result)` produces ProseMirror text nodes: an external
  label text with a `link` mark targeting `dsh-doc://…` or `dsh-class://…`,
  followed by a space.
- `linkKind(href)` classifies a link.

### `src/client.js` — browser entry, views, and store

- **CDN loader**: the only dynamic `import()` calls; pinned Tiptap 3.35.3
  modules from esm.sh (canonicalized so the ProseMirror package graph is
  shared).
- **Chunk loader**: memoized `require.async` for `graph`, `documents`, and
  `editor`.
- **Workspace store**: module-level `Map` keyed by the Plaza workspace; both
  the canvas and the editor panel subscribe to the same store. Updates
  are emitted immediately and mark changed documents dirty; there is no
  debounce or unmount/pagehide flush. The canvas owns the **Ctrl+S** save
  shortcut, which writes the active document with `writeWorkspaceDocument`,
  marks it saved, and updates the Plaza tab record. Structural operations
  (document creation, deletion, and missing-cardId migration) write/delete
  their files immediately; tab open/close/reorder and active-tab changes only
  update the Plaza tab record. The editor panel connects with `persist: false`
  for the initial record sync.
- **Workspace loading**: `useWorkspaceConnection` receives the `workspace` prop
  from Plaza, calls `GET /api/kgd/directory` for it (or lets the Host fall back
  to the Plaza workspace), parses each Markdown file into a document, and
  applies the record's `documentOrder`/`activeDocumentId` when the record's
  `workspaceId` matches the current workspace. `documentOrder` contains only
  the open tabs; `workspace.documents` still contains every file.
- **DocumentCanvas**: a top row above the editor with filename-only
  open-document tabs (drag-reorder, close) and a **+** button at the right end
  of the tab row, then the `DocumentEditor`. The + opens `DocumentExplorer`, a
  chat-session-style workspace file explorer over `workspace.documents`:
  workspace path in the header, filter with match highlighting,
  Markdown file rows with the chat-session Files tree styling, an open marker,
  and an inline **New document** row. Selecting a file opens it as a tab;
  creating a document assigns a Card id and opens it as a tab. Closing a tab
  removes it from `documentOrder` but leaves the file. The
  formatting toolbar is a
  floating selection popup owned by the editor; the active document's
  title/metadata header is only in the right-side editor panel.
  It measures the `.dsw-kgd-nav` height and reports it through Plaza's
  `registerPanelInset` callback so the editor panel/rail starts below the
  document tab row. The nav extends across Plaza's permanent rail gutter so
  the strip above the panel stays filled by the tab row. The editing scroll region
  reserves Plaza's
  `--dsw-plaza-editor-overlap` as a right margin and transitions it with the
  panel, keeping the centered document page in the remaining visible space.
  A dirty tab shows a dot; **Ctrl+S** (Cmd+S on macOS) saves the active
  document and shows a saved/error toast.
- **DocumentEditor**: loads Tiptap, constructs the editor with
  `contentType: 'markdown'`, owns the formatting toolbar (a fixed-position
  popup shown near a non-empty selection while the editor is focused), and owns the
  Ctrl+Enter search palette.
  `getMarkdown()` is sent to the in-memory store on each update; the file is
  written only on an explicit Ctrl+S save. Link clicks to `dsh-doc://` are
  intercepted to open the target document; `dsh-class://` clicks are
  prevented.
- **DocumentEditorPanel**: title editing, file name, bound entity metadata
  (label, IRI, classes, document id, updated
  time), References/Backlinks lists, workspace + graph
  stats, unresolved/self-reference counts, and explicit **Delete document**
  confirmation (the only UI path that deletes a file).
- **KgdRenderBoundary**: local error boundary around both views, logging
  `dsh-kgd:` errors with the failure text instead of blanking Plaza.

## Persistence and state

- Markdown files in the Plaza workspace are the source of truth. The Plaza
  record mirrors the parsed workspace for the Host transform and stores
  `workspaceId`, `documentOrder` (open tabs), and `activeDocumentId`.
- A new tab starts with `record === null`; once Plaza reports status `ready`,
  the canvas loads the inherited Plaza workspace and calls `onChange(workspace)`.
- If the workspace is already loaded in this browser module session,
  its live store remains authoritative over the stale record echo.
- Switching the active file, editing the title, editing Markdown, creating or
  deleting files, reordering tabs, and clicking relationship rows all go
  through the store. Content edits stay in memory until **Ctrl+S**; explicit
  create/delete operations write/delete through `/api/kgd/file`. The latest
  workspace is mirrored through Plaza's `onChange` → `putTab` on saves,
  structural file operations, and tab-state changes.

## Interaction flow: Ctrl+Enter search

1. A capture-phase keydown listener on the Tiptap DOM element watches for
   Ctrl+Enter (also Meta+Enter), ignoring repeats/composition/other modifiers.
2. It prevents the event from reaching Plaza's page-level Ctrl+Enter handler
   and calls `plaza.search.open({ anchor, onSelect })`. The palette UI and
   search index live in dsh-plaza.
3. The palette searches the shared context (KGD Cards, KGV entities/classes,
   Workbench Cards) with All/Entities/Cards/Classes filters.
4. KGD's `onSelect` adapts the result: own document -> `dsh-doc://`, Workbench
   Card -> `dsh-card://`, KGV entity -> `dsh-entity://`, class ->
   `dsh-class://`.
5. The editor inserts the adapted link plus a trailing space.
6. The editor's `onUpdate` serializes the new Markdown into the in-memory
   workspace; the file is written on **Ctrl+S**.

## Constraints

- **No runtime build step** — plain JS chunks and the Host entry.
- **Tiptap CDN** — esm.sh ESM for Tiptap 3.35.3; network access is required
  when an editor opens for the first time.
- **Pinned URLs** — do not float the Tiptap version; stay on a CDN that
  canonicalizes shared ProseMirror dependencies (esm.sh), or the keyed-plugin
  duplicate-instance error returns.
- **Tiptap timeout** — CDN loading times out after 20 seconds and shows the
  editor error state with **Retry**; document/graph chunk loading also offers
  **Retry**.
- **Theme tokens** — all plugin CSS uses `--dsw-alias-*` tokens (artwork uses
  its own colors).
- **No Harness Client package imports** — only the shared `react` module is
  required by the Client entry.
- **Host provider required** — see the Plaza `sanitizeTab` constraint above.
- **Host file API** — the client recreates the workspace only through
  `/api/kgd`; the route defaults to required authentication.
- **One document per entity file** — the `.md` filename stem is the
  document/entity id; files are flat inside the Plaza workspace.
- **Class/ontology constraints** — intentionally not enforced; see the open
  section in [`requirements/REQ-0.md`](requirements/REQ-0.md).

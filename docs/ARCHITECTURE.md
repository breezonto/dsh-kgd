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
│   Plaza canvas + right-side editor                       │   │   plaza.registerProvider({   │
│   per-workspace store (debounced onChange)               │   │     id: 'kgd',               │
│   Tiptap CDN loader (the only dynamic import())         │   │     label, description,      │
│   Ctrl+Enter search palette, toolbar                    │   │     transform: kgdTransform  │
│                                                          │   │   })                         │
│   └─ require.async('./client.graph.js')                 │   └──────────────────────────────┘
│   └─ require.async('./client.documents.js')             │
│   └─ require.async('./client.editor.js')                │
│                                                          │
│   plazaClient.register({ id:'kgd', canvas, editor })     │
└──────────────────────────────────────────────────────────┘
```

## Data flow

```
Plaza record (workspace)
   │ normalizeWorkspace / seedWorkspace
   ▼
workspace { schemaVersion, workspaceId, documents, documentOrder, activeDocumentId }
   │
   ├─ document.markdown ──► @tiptap/markdown parse ──► Tiptap editor
   │        ▲                                              │
   │        └────────────── editor.getMarkdown() ◄─────────┘
   │
   ├─ document.markdown ──► extractReferences() ──► dsh-doc:// targets
   │                                              └─ buildRelationships()
   │                                                    ├─ edges [from,to]
   │                                                    ├─ outgoing/incoming
   │                                                    ├─ unresolved
   │                                                    └─ selfReferences
   │
   └─ Ctrl+Enter ──► mockGraphDatabase.search(query)
                          └─ insert label as link mark ──► editor content
```

## Module boundaries

### `index.js` — Host provider and corpora

- Declares `inject = ['plaza']`.
- `apply(ctx)` calls `ctx.plaza.registerProvider({ id: 'kgd', label:
  'Ontology Documents', description, transform: kgdTransform })` and registers
  the disposer with `ctx.effect`.
- `kgdTransform(record)` lists the workspace's documents and the document ids
  each one references. It strips code fences before extracting
  `dsh-doc://` links (including autolinks), ignores self-references and links
  to missing documents, and includes each document body truncated to 4000
  characters.
- The Host provider row is required beyond the Client registration because
  Plaza's Host `sanitizeTab` validates stored tab provider ids against its
  provider registry.

### `src/client.graph.js` — mock graph database

Pure data + search:

- `MOCK_CLASSES`: id, IRI, label, description, `superClassId`.
- `MOCK_ENTITIES`: id, IRI, label, aliases, `classIds`, description.
- `DOCUMENT_SEEDS`: `{ entityId, markdown }` for the initial workspace.
- `createMockGraphDatabase(options)` returns:
  - `getEntity(id)`, `getClass(id)`;
  - `listEntities()`, `listClasses()`;
  - `entityClasses(id)` (direct class + ancestors);
  - `classAncestors(id)`, `classLabel(id)`;
  - `search(query, { kinds, limit })` with ranked matching over label, alias,
    id, IRI, class labels, superclass, and description;
  - `stats()`.

The editor/panel call only this interface. A real graph store can replace it
by matching the same shape.

### `src/client.documents.js` — document model and references

Pure functions:

- **Normalization**: `normalizeDocument`, `normalizeWorkspace` validate the
  persisted record, fill missing timestamps, and repair order/active ids.
- **Seeding**: `seedWorkspace(db, seeds, options)` turns seed documents into the
  first workspace, skipping ids not present in the graph database.
- **Document operations**: `createDocumentFromEntity`, `ensureDocument`,
  `activateDocument`, `openOrCreateDocument`, `renameDocument`,
  `setDocumentMarkdown`, `deleteDocument`, `listDocuments`.
- **Reference extraction**: `stripCodeFences`, `extractReferences`,
  `referenceHref`, `parseReferenceHref`.
- **Relationships**: `buildRelationships(workspace)` returns
  `{ edges, outgoing, incoming, unresolved, selfReferences }`.
  - Only `dsh-doc://` links to existing documents become edges.
  - Parallel mentions collapse to one edge per ordered pair.
  - Self-references are reported but not edges.
  - Links to ids without a document are reported as `unresolved`.
  - `dsh-class://` links are ignored for relationships.

### `src/client.editor.js` — Tiptap seam

Pure configuration helper:

- `buildExtensions({ StarterKit, Markdown })` configures StarterKit's Link
  extension with protocols `dsh-doc` and `dsh-class`, disables autolink/paste,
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
- **Workspace store**: module-level `Map` keyed by `workspaceId`; both the
  canvas and the right-side editor subscribe to the same store. Updates are
  emitted immediately and persisted with a 350 ms debounce; `attachPersist`
  flushes on unmount. The canvas creates/seeds the store for a new tab and is
  the **only** persister; the editor panel connects with `persist: false`
  because Plaza does not key it per tab. This prevents a dirty old-tab store
  from flushing through the editor's newly updated `onChange` after a tab
  switch. The canvas also flushes on `pagehide` and when the page becomes
  hidden.
- **DocumentCanvas**: a top row above the editor with title-only document tabs
  (drag-reorder, close/delete) and the entity picker, then the
  `DocumentEditor`. The editor's formatting toolbar is portaled into the
  right-side editor panel; the active document's title/metadata header is also
  only in that panel.
- **DocumentEditor**: loads Tiptap, constructs the editor with
  `contentType: 'markdown'`, owns the formatting toolbar (portaled into the
  right-side editor panel via a module-level node host), and owns the
  Ctrl+Enter search palette (also opened by the toolbar **Search** button).
  `getMarkdown()` is sent to the store on each update. Link clicks to
  `dsh-doc://` are intercepted to open the target document; `dsh-class://`
  clicks are prevented.
- **DocumentEditorPanel**: title editing, bound entity metadata (label, IRI,
  classes, document id, updated time), References/Backlinks lists, Markdown
  source/copy, workspace + graph stats, unresolved/self-reference counts, and
  delete confirmation.
- **KgdRenderBoundary**: local error boundary around both views, logging
  `dsh-kgd:` errors with the failure text instead of blanking Plaza.

## Persistence and state

- Plaza persists one record per tab. Our record is the workspace.
- A new tab starts with `record === null`; once Plaza reports status `ready`,
  the canvas seeds the workspace from `DOCUMENT_SEEDS` and calls
  `onChange(seeded)`.
- Normalization accepts an existing workspace; if its workspace id has a live
  store, the store (not the stale record echo) remains authoritative for the
  mounted session.
- Switching the active document, editing the title, editing Markdown, creating
  or deleting documents, and clicking relationship rows all go through the
  store. The Host receives the latest workspace through Plaza's
  `onChange` → `putTab`.

## Interaction flow: Ctrl+Enter search

1. A capture-phase keydown listener on the Tiptap DOM element watches for
   Ctrl+Enter (also Meta+Enter), ignoring repeats/composition/other modifiers.
2. It prevents the event from reaching Plaza's page-level Ctrl+Enter handler
   and opens a fixed-position palette next to the caret (clamped to the
   viewport).
3. The palette input is focused. Query changes call
   `db.search(query, { kinds, limit: 40 })`; results are partitioned into
   Entities then Classes, with All/Entities/Classes tabs.
4. Arrow keys move the active result and keep it scrolled into view; Enter
   inserts (IME composition is ignored), Esc closes and returns focus to the
   editor. Clicking a filter keeps the input focused. Clicking outside closes.
5. Insertion:
   - Entity results call `ensureDocument` first, then insert a
     `[label](dsh-doc://id)` link.
   - Class results insert `[label](dsh-class://id)`.
   - A trailing space is inserted after the label.
6. The editor's `onUpdate` serializes the new Markdown and schedules the
   workspace save.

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
- **No Harness Client package imports** — only the baseline `react` module is
  required by the Client entry.
- **Host provider required** — see the Plaza `sanitizeTab` constraint above.
- **One document per entity** — document ids are entity ids.
- **Class/ontology constraints** — intentionally not enforced; see REQ-5.

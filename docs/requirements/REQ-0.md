# REQ-0 — Current requirements (dsh-kgd)

> Current-state baseline. Detailed feature records live in `REQ-N.md`; retired
> or superseded records are summarized in [`ARCHIVE.md`](ARCHIVE.md). New
> requirements use the same format: summary, behaviour/acceptance criteria,
> design notes, and status.

## Functional requirements (current state)

| Area | Current behaviour |
|---|---|
| Editor | Tiptap Markdown editor in the main area; formatting toolbar pops up near selected text; Tiptap/ProseMirror modules load once from pinned esm.sh ESM URLs. |
| Saving | Editing updates the shared in-memory workspace and marks the tab unsaved (dot); Ctrl+S/Cmd+S writes the active document's Markdown file and clears the marker. There is no background autosave. Tab open/close/reorder updates Plaza's tab record; creating/deleting documents writes/deletes their files immediately (REQ-27). |
| Documents | One `<id>.md` file per entity in the Plaza workspace; frontmatter carries entity metadata and the Markdown body is edited. Each document is also a Plaza Card with a `CD` id. |
| Open tabs | `documentOrder` lists open tabs; **×** closes a tab and keeps its file; right-panel **Delete document** is the only file deletion. |
| Document explorer | **+** at the right end of the tab row opens the chat-session-style workspace file explorer: filter, open marker, and inline new-document creation. |
| Navigation | Document tabs sit in a row above the editor; the view has no left sidebar. The right-side editor panel starts below the tab row. |
| Search | Ctrl+Enter opens Plaza's shared entity/Card search; results insert labels/references or open documents. |
| Relationships | `dsh-doc://` links create directed document relationships; `dsh-class://` links are labels; `dsh-card://` and `dsh-entity://` links are Card relationships. |
| Right panel | Card data (Markdown source) → collapsible Metadata → collapsible Relationships & properties. |
| Workspace | KGD has no working-directory setting; it inherits Plaza's workspace and uses its root for flat `.md` files. |
| Cards/shared context | Documents and ontology classes register in `plaza.shared`; missing Card ids are assigned through `plaza.cards.createId()`. |
| Layout | The document editing page stays centered in the space left of Plaza's right panel and follows the panel transition. |
| Host | `kgd` Plaza provider + `kgdTransform`, plus authenticated `/api/kgd` file CRUD for the workspace. |

## Non-functional requirements

- **Zero runtime build step:** plain JavaScript; Tiptap loads from pinned CDN
  ESM URLs through dynamic `import()` in `src/client.js` only.
- **Graceful degradation:** Tiptap load failure shows an error with **Retry**;
  graph/document chunk load failure shows an error state; a local render
  boundary reports the failure instead of blanking Plaza.
- **Testability:** graph/document/reference/relationship logic and Tiptap
  configuration are pure Node-testable chunks.
- **Theme consistency:** UI uses `--dsw-alias-*` tokens and Plaza's font-scale
  variable; no Harness Client package imports.

## Constraints (imposed by DSH / Plaza / Tiptap)

1. A dependent plugin registers twice: Host `plaza.registerProvider` and Client
   `plazaClient.register`, both with id `kgd`.
2. The Host provider id must exist because Plaza validates tab provider ids.
3. The client half is chunked: package-local `client.*.js` chunks load through
   `require.async` and are cache-busted by the entry `src/client.js` rev.
4. Only baseline React is available; Tiptap comes from pinned CDN imports.
5. The Markdown body is the source of truth for content; references use
   Markdown links with custom protocols.
6. File access goes through the Host route `/api/kgd`; KGD inherits its
   workspace from `ctx.plaza.getWorkspace()`.

## Open items / roadmap

- Class documents and ontology-level constraints (see REQ-5).
- Replace the built-in ontology classes/graph store with a real RDF/SPARQL store.
- Explicit save state and conflict handling for shared workspaces.
- Richer graph visualization of document relationships.

## Convention for `REQ-N.md`

Each requirement file states at minimum: summary, behaviour/acceptance criteria,
design notes and constraints, and status.

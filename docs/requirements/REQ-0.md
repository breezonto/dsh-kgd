# REQ-0 — Current requirements (dsh-kgd)

> This is the sole requirements record for `dsh-kgd`. It describes current
> behavior, not a changelog; earlier feature records remain in git history.
> Update this file in place when behavior changes.

## Functional requirements (current state)

| Area | Current behaviour |
|---|---|
| Editor | Tiptap Markdown editor in the main area. A formatting toolbar appears near a text selection. Tiptap/ProseMirror modules load once from pinned esm.sh ESM URLs. |
| Saving | Editing updates the shared in-memory workspace and marks the tab unsaved (dot). Ctrl+S/Cmd+S writes the active document's Markdown file and clears the marker. There is no background autosave. |
| Documents | One `<id>.md` file per document in the Plaza workspace; frontmatter carries entity metadata and the Markdown body is edited. Each document is also a Plaza Card with a `CD` id. |
| Open tabs | `documentOrder` lists open tabs; **×** closes a tab and keeps its file. Tab open/close/reorder updates Plaza's tab record; creating/deleting documents writes/deletes their files immediately. Right-panel **Delete document** is the only file deletion. |
| Document explorer | **+** at the end of the tab row opens the chat-session-style workspace file explorer with filtering, open markers, and inline new-document creation. |
| Navigation | Document tabs sit in a row above the editor; the view has no left sidebar. Plaza's right-side editor panel starts below the tab row. |
| Search | Ctrl+Enter opens Plaza's shared entity/Card search. Results insert labels/references or open documents. |
| Relationships | `dsh-doc://` links create directed document relationships; `dsh-class://` links are labels; `dsh-card://` and `dsh-entity://` links are Card relationships. |
| Editor panel | Collapsible **Metadata** → collapsible **Relationships & properties**. |
| Workspace | KGD has no working-directory setting; it inherits Plaza's workspace and stores flat `.md` files at its root. |
| Cards/shared context | Documents and ontology classes register in `plaza.shared`; missing Card ids are assigned through `plaza.cards.createId()`. |
| Layout | The document editing page stays centered in the space left of Plaza's editor panel and follows the panel transition. |
| Host | `kgd` Plaza provider and `kgdTransform`, plus authenticated `/api/kgd` file CRUD for the workspace. |

## Class and ontology constraints (open)

The current model is intentionally minimal: classes are not documents, class
links are labels, no class-document API or constraint enforcement exists, and
the mock graph database is not an OWL reasoner. The following decisions remain
open and must not be hidden inside an implementation without an explicit
product choice:

1. **Class identity:** is a class a document/entity with class metadata, a
   separate vocabulary referenced by `dsh-class://`, or a distinct document
   editor mode?
2. **Ontology storage and ownership:** per-document frontmatter, a dedicated
   ontology document, graph-database records, or an external RDF/OWL file; and
   which source is canonical when workspaces share a class?
3. **Constraint representation:** SHACL shapes, OWL restrictions/axioms, or a
   small custom schema; which constraint kinds are in scope first?
4. **Binding and validation:** how constraints inherit through the class
   hierarchy, when validation runs (live, on save, or explicit), and whether
   violations block or warn.
5. **Typed relationships and import:** whether `instanceOf`, `subClassOf`,
   `domain`, and `range` become typed edges, and how RDF/OWL/SHACL prefixes and
   IRIs map on import/export.
6. **Migration:** existing `dsh-class://` links must remain stable if a class
   later becomes a document.

## Non-functional requirements

- **Zero runtime build step:** plain JavaScript; Tiptap loads from pinned CDN
  ESM URLs through dynamic `import()` in `src/client.js` only.
- **Graceful degradation:** Tiptap load failure shows an error with **Retry**;
  graph/document chunk load failure shows an error state; a local render
  boundary reports failure instead of blanking Plaza.
- **Testability:** graph/document/reference/relationship logic and Tiptap
  configuration are pure Node-testable chunks.
- **Theme consistency:** UI uses `--dsw-alias-*` tokens and Plaza's font-scale
  variable; no Harness Client package imports.

## Constraints (imposed by DSH / Plaza / Tiptap)

1. A dependent plugin registers twice: Host `plaza.registerProvider` and Client
   `plazaClient.register`, both with id `kgd`.
2. The Host provider id must exist because Plaza validates tab provider ids.
3. The Client half is chunked: package-local `client.*.js` chunks load through
   `require.async` and are cache-busted by the entry `src/client.js` rev.
4. Only baseline React is available; Tiptap comes from pinned CDN imports.
5. The Markdown body is the source of truth for content; references use
   Markdown links with custom protocols.
6. File access goes through the Host route `/api/kgd`; KGD inherits its
   workspace from `ctx.plaza.getWorkspace()`.

## Open items / roadmap

- Resolve the class and ontology-constraint questions above.
- Replace the built-in ontology classes/graph store with a real RDF/SPARQL
  store.
- Explicit save state and conflict handling for shared workspaces.
- Richer graph visualization of document relationships.

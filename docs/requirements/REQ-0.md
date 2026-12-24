# REQ-0 — Baseline requirements (dsh-kgd)

> This is the baseline requirements document. New requirements are added as
> `REQ-1.md`, `REQ-2.md`, … in this folder, one file per requirement/feature.
> `REQ-N.md` files capture proposals and decisions.

## Functional requirements (current state)

| # | Requirement | Status |
|---|---|---|
| 1 | Use **Tiptap** as the Markdown document editor. | ✅ Tiptap 3.35.3 (core + starter-kit + markdown) via pinned esm.sh ESM. |
| 2 | Each document represents and describes one entity; frontmatter supplies entity metadata and the Markdown body is the text content. | ✅ One `<id>.md` file per entity; frontmatter + body (REQ-16). |
| 3 | The view is backed by working-directory entities and ontology classes. | ✅ File-derived entities + built-in classes; class/ontology constraints still open (REQ-5). |
| 4 | A search context menu opens with Ctrl+Enter to search an entity or class and insert its label into the text. | ✅ Palette with ranked search, filters, and label insertion. |
| 5 | Retrieve entities from the working-directory files and classes from the ontology. | ✅ File-derived entities + built-in classes in `src/client.graph.js`. |
| 6 | A relationship is made when a document refers to another document. | ✅ `dsh-doc://` links → directed relationship graph. |
| 7 | Class and ontology-level constraints are not resolved yet and must be captured as requirements. | ✅ `REQ-5.md` records current behavior, open questions, and proposed increments. |
| 8 | Organize the project like `dsh-kgv` (Host entry, split client chunks, docs, tests, manifest). | ✅ |
| 9 | Persist documents as Markdown files in the Plaza workspace and tab state through Plaza. | ✅ Files via `/api/kgd`; record mirror + tab order/active via Plaza (REQ-16). |
| 10 | Register as a dependent plugin of `dsh-plaza`. | ✅ Host provider + Client data view, provider id `kgd`. |
| 11 | Put document tabs at the top of the view area instead of a left sidebar. | ✅ (REQ-6) |
| 12 | Remove the active document title/entity/count header from the editor area; keep metadata in the right-side panel. | ✅ (REQ-7) |
| 13 | Document tabs mimic Plaza tabs: title-only labels, drag-reorder, and a close/delete control. | ✅ (REQ-8) |
| 14 | The Ctrl+Enter search palette uses DSH theme tokens for its surface, elevation, borders, labels, hover fills, and controls so it matches both dark and light themes. | ✅ (REQ-9) |
| 15 | Document tabs sit above the editor; the formatting toolbar pops up near selected text. | ✅ (REQ-18) |
| 16 | Load Tiptap from esm.sh so the Tiptap/ProseMirror dependency graph shares one module per version and avoids the keyed-plugin duplicate-instance error. | ✅ (REQ-11) |
| 17 | Place the Document for entity picker and Open or create controls to the left of the document tabs row. | Removed by REQ-16 |
| 18 | Remove the Documents / document-count / relationship-count summary from the tab row. | ✅ (REQ-15) |
| 19 | Edit `.md` files in a configurable directory with create/read/update/delete and move the former mock entities into files; remove the entity picker/label. | ✅ (REQ-16; workspace now inherited via REQ-25) |
| 20 | Remove the Search button from the editor toolbar; keep the Ctrl+Enter search palette. | ✅ (REQ-17) |
| 21 | Show the formatting toolbar as a popup on text selection in the editor, not in the right-side panel. | ✅ (REQ-18) |
| 22 | Add a + button in the document tab row to open an existing Markdown file. | Superseded by REQ-20 |
| 23 | Keep files in the Plaza workspace when closing tabs; tab × closes, right-panel delete deletes, and + lists/reopens workspace files. | ✅ (REQ-20) |
| 24 | Start the right-side editor panel below the document tabs bar so it does not occlude the tabs or +. | ✅ (REQ-21) |
| 25 | Represent every document as a Plaza Card, use Plaza's shared context/search, and unify the right-panel section order. | ✅ (REQ-23) |
| 26 | Remove the new-file control from the tab row; **+** opens a chat-session-style workspace file explorer to open an existing document or create a new one. | ✅ (REQ-24) |
| 27 | Inherit the workspace from Plaza settings instead of owning a working-directory setting; remove the right-panel path field. | ✅ (REQ-25) |
| 28 | Keep the document editing region horizontally centered in the space left of Plaza's right panel, moving smoothly with the panel's open/hide transition. | ✅ (REQ-26) |

## Non-functional requirements

- **Zero runtime build step:** plain JavaScript; Tiptap loads from pinned CDN
  ESM URLs via dynamic `import()` in `src/client.js` only.
- **Graceful degradation:** Tiptap load failure shows an error with **Retry**;
  graph/document chunk load failure shows an error state. A local render
  boundary reports the failing stack instead of blanking Plaza.
- **Testability:** graph data/search, document/reference/relationship logic,
  and Tiptap configuration/insertion content are pure Node-testable chunks.
- **Theme consistency:** UI uses `--dsw-alias-*` tokens; no Harness Client
  package imports.
- **File-backed data:** entities live as Markdown files in the working
  directory; ontology classes remain built-in and may be replaced behind the
  graph-database interface.

## Constraints (imposed by DSH / Plaza / Tiptap)

1. **A dependent plugin registers twice.** Host `plaza.registerProvider` and
   Client `plazaClient.register`; both ids are `kgd`.
2. **The Host must know the provider id.** Plaza's Host `sanitizeTab` validates
   tab provider ids against its provider registry.
3. **Client half is chunked.** Package-local `client.*.js` chunks are loaded
   with `require.async`; pure chunks never call `require` or dynamic
   `import()`. Chunks are cache-busted by the entry `src/client.js` rev.
4. **Only baseline React is required.** Tiptap comes from pinned CDN imports.
5. **Markdown body is the source of truth for content.** Tiptap produces it
   with `@tiptap/markdown`; references are Markdown links with custom
   protocols.
6. **Plaza Ctrl+Enter** toggles chat only outside editable controls and open
   menus; the editor's handler owns the shortcut inside the document.
7. **File access goes through the Host route.** The Client/Plaza bundle cannot
   read or write arbitrary host files directly; `/api/kgd` owns working
   workspace listing and file create/update/delete (default auth required). With
   no explicit directory, the Host resolves the workspace through
   `ctx.plaza.getWorkspace()`.

## Roadmap

- ~~Tiptap Markdown editor, document model, mock graph, Ctrl+Enter search,
  document-reference relationships.~~ **Done** — see REQ-1…REQ-4.
- **Open:** class documents and ontology-level constraints (REQ-5).
- **Open:** replace the built-in ontology classes/graph store with a real
  RDF/SPARQL store.
- ~~**Done:** document import/export as Markdown files with frontmatter.~~
- **Open:** explicit save state / conflict handling for shared workspaces.
- **Open:** richer graph visualization of document relationships.

## Convention for `REQ-N.md`

Each requirement file states at minimum:

- **Summary** — one line.
- **Motivation** — why.
- **Behavior / acceptance criteria** — checkable outcomes.
- **Design notes / constraints** — anything DSH/Plaza/Tiptap-specific.
- **Status** — proposed / in-progress / done / blocked.

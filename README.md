# dsh-kgd

Markdown documents backed by Knowledge Graph entities and Ontology classes for
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) via
[dsh-plaza](../dsh-plaza/README.md).

Adds an **Ontology Documents** data view to Plaza. A workspace is a collection
of Markdown documents; each document is bound to one entity from a **mock graph
database** and describes it. The body is edited with
[Tiptap](https://tiptap.dev) and stored as Markdown. Press **Ctrl+Enter** in a
document to search entities and classes and insert their labels. A
`dsh-doc://` link to another document creates a **relationship** between the two
documents; backlinks are shown in the right-side editor panel.

The class/ontology-constraint representation is deliberately still open. The
current behavior and the unanswered questions are recorded in
[`docs/requirements/REQ-5.md`](docs/requirements/REQ-5.md).

## What it adds

- An **Ontology Documents** tab in Plaza with:
  - a **top row above the editor** with document tabs (title only, like
    Plaza's tabs: drag to reorder, `×` to delete) and the **Document for
    entity** picker with **Open or create** to the left of the tabs;
  - a **formatting toolbar in the right-side editor panel** (Search, heading
    selector, B/I/U/S, lists, quote, code, undo/redo);
  - a **Tiptap Markdown editor** in the main area;
  - a **search context menu** opened with **Ctrl+Enter** (or Meta+Enter on
    macOS) near the caret, plus a **Search** toolbar button for mouse users.
    It uses DSH's theme tokens (menu surface, elevation, hover/label/border
    tokens), so it follows the active light or dark theme;
  - a right-side editor panel with the document metadata, entity IRI and
    classes, references, backlinks, Markdown source, workspace stats, and
    document deletion;
- **Tiptap v3** loaded from pinned esm.sh ESM URLs, including
  `@tiptap/markdown`, so the editor body is parsed from and serialized back to
  Markdown.
- A **mock graph database** (`src/client.graph.js`) with entities, classes,
  class hierarchy, aliases, descriptions, ranked search, and seed documents.
  The view only depends on the small `GraphDatabase` shape, so it can be
  replaced by a real graph store later.
- **Relationships from document references.** Each document has one entity;
  a `dsh-doc://` link to another document is a directed relationship
  (`from -> to`). Multiple mentions collapse to one relationship. Self
  references and references to missing documents are reported separately.
  Class references (`dsh-class://`) are labels only and do not create document
  relationships yet.
- **Persistence** of the workspace through Plaza's per-tab record. Edits are
  saved automatically (debounced) and active-document selection, titles,
  relationships, and Markdown bodies survive leaving and re-entering the view.
- A Host-side Plaza provider with a `transform(data) -> corpora` summary for
  agent integrations. The transform lists documents and document relationships
  and includes each Markdown body (bounded to 4000 characters per document).

## Usage

1. Install **dsh-plaza** and enable it.
2. Install this bundle (`@local/dsh-kgd`) from this directory.
3. Open Plaza and choose **+ → Ontology Documents**.
4. A new tab starts with the mock graph's seed documents. Choose a document tab
   from the row above the editor (the **Document for entity** picker and
   **Open or create** sit to the left of the tabs) or create one for another entity
   with that picker. Drag a tab left/right to reorder it; click its `×` to
   delete that document. The formatting toolbar lives in the right-side editor
   panel.
5. In the editor, press **Ctrl+Enter** to search entities and classes. Use
   **↑/↓**, **Enter**, and **Esc**; filter with **All / Entities / Classes**.
   Selecting an entity inserts its label as a link to that entity's document.
   If the entity has no document yet, a document is created for it.
   The **Search** toolbar button opens the same palette for mouse users.
6. Open the right-side editor panel to see the bound entity metadata, the
   **Relationships** section (references and backlinks), the Markdown source,
   and workspace/graph stats. Collapse it with the fold button in its head,
   reopen it from the collapsed right-edge **Editor** rail, or use Plaza's
   header panel toggle.
7. Click a `dsh-doc://` link inside a document to open its document. Clicking a
   link to an entity that has no document yet creates that document.

## Document and reference model

The workspace is the Plaza record:

```js
{
  schemaVersion: 1,
  workspaceId: "ws-…",
  documents: {
    "knowledge-graph": {
      id: "knowledge-graph",
      entityId: "knowledge-graph",
      title: "Knowledge graph",
      markdown: "# Knowledge graph\n\n…",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z"
    }
  },
  documentOrder: ["knowledge-graph", "ontology", "…"],
  activeDocumentId: "knowledge-graph"
}
```

`entityId` is the metadata that binds the document to an entity in the graph
database. `title` is the editable display title (defaults to the entity label).
`markdown` is the document's text content.

Reference syntax in the Markdown body:

```markdown
[Knowledge graph](dsh-doc://knowledge-graph)   document reference (relationship)
[Person](dsh-class://person)                  class reference (not a relationship)
```

The graph editor displays a document reference as a link with the entity's
label; the target is the entity/document id. Deleting a document removes its
document node; other documents keep their links, which then appear as
unresolved references.

## Mock graph database

The default dataset lives in `src/client.graph.js` and contains:

- classes `Thing`, `Agent`, `Person`, `Organization`, `Artifact`, `Software`,
  `Document`, `Concept`, `Process` with `superClassId` links;
- entities such as `Knowledge graph`, `Ontology`, `Entity`, `Relationship`,
  `Resource Description Framework`, `DeepSeek Harness`, `Plaza`, `Tiptap`,
  `Ontology Documents`, `Ada Lovelace`, `Charles Babbage`, and others;
- aliases, descriptions, direct classes, and class hierarchy resolution;
- ranked, case-insensitive search over label, aliases, id, IRI, class label,
  superclass, and description;
- seed Markdown documents for the core entities so relationships work on first
  open.

The interface returned by `createMockGraphDatabase()` is:

| Method | Purpose |
|---|---|
| `getEntity(id)` / `getClass(id)` | Look up one entity or class. |
| `listEntities()` / `listClasses()` | Sorted lists for pickers. |
| `entityClasses(id)` | Direct class plus its ancestors. |
| `classAncestors(id)` | Parent chain. |
| `search(query, { kinds, limit })` | Ranked entity/class search. |
| `stats()` | Entity, class, and seed counts. |

To replace it, keep the same method shape or adapt the view; `client.js` only
uses `getEntity`, `listEntities`, `entityClasses`, `stats`, and `search`.

## Requirements and constraints

- DeepSeek Harness `0.3.0-rc.2` (declared as `^0.3.0-rc.2`).
- The `dsh-plaza` plugin installed and enabled.
- The Web GUI.
- Browser internet access to load Tiptap v3 from esm.sh
  (`@tiptap/core`, `@tiptap/starter-kit`, `@tiptap/markdown` at `3.35.3`).
- No runtime build step; the plugin is plain ESM browser chunks plus the Host
  entry.

## Install

1. Install **dsh-plaza** first.
2. In DSH: **Settings → Plugins → Add plugin**, choose this directory, or use
   `plugin_manager` `install_bundle` with this directory as the target.
3. Enable the **Ontology Documents** row if necessary.

## Test

```sh
cd test && node --test
```

The Node tests cover the mock graph, ranked search, document model,
Markdown-reference extraction, relationship computation, Tiptap configuration
and insertion content, the Host transform/provider, and the Client provider
registration. Browser/Tiptap rendering is not covered by the Node harness; see
[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

## Documentation

- [`AGENTS.md`](AGENTS.md) — shared context and hard-won DSH constraints.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — module boundaries and data flow.
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) — debug loop, tests, manual checklist.
- [`docs/requirements/REQ-0.md`](docs/requirements/REQ-0.md) — baseline requirements.
- [`docs/requirements/REQ-1.md`](docs/requirements/REQ-1.md) — Tiptap editor and document model.
- [`docs/requirements/REQ-2.md`](docs/requirements/REQ-2.md) — Ctrl+Enter search context menu.
- [`docs/requirements/REQ-3.md`](docs/requirements/REQ-3.md) — mock graph database.
- [`docs/requirements/REQ-4.md`](docs/requirements/REQ-4.md) — document-reference relationships.
- [`docs/requirements/REQ-5.md`](docs/requirements/REQ-5.md) — open class/ontology-constraint requirements.

## Known limitations

- The graph database is a local mock, not a live triple store or SPARQL
  endpoint.
- There is no class document, class hierarchy editor, or validation of
  ontology-level constraints yet; that is the subject of REQ-5.
- The Markdown editor supports the StarterKit subset: headings H1–H3,
  paragraphs, bold/italic/underline/strike, bulleted/ordered lists,
  blockquotes, inline and fenced code, horizontal rules, and links. Tables,
  images, task lists, and raw HTML are not preserved yet; unsupported
  constructs may be normalized when a document is edited.
- One document per entity (documents are keyed by `entityId`).
- Tiptap is loaded from a CDN at runtime, so the first editor open needs
  network access.
- The UI text is English; plugin display metadata is English and Simplified
  Chinese.

# dsh-kgd

File-backed Markdown documents with Ontology classes for
[DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) via
[dsh-plaza](../dsh-plaza/README.md).

Adds an **Ontology Documents** data view to Plaza that edits Markdown files in
the Plaza workspace. Each file is one entity document with optional
frontmatter metadata; every document is also a Plaza **Card** with a `CD` id in
its frontmatter. The body is edited with
[Tiptap](https://tiptap.dev) and stored as Markdown. Press **Ctrl+Enter** in a
document to open Plaza's shared entity/Card search and insert a reference. A
`dsh-doc://` link to another document creates a **relationship** between the two
documents; backlinks are shown in the right-side editor panel.

The class/ontology-constraint representation is deliberately still open. The
current behavior and the unanswered questions are recorded in
[`docs/requirements/REQ-5.md`](docs/requirements/REQ-5.md).

## What it adds

- An **Ontology Documents** tab in Plaza with:
  - a **top row above the editor** with open-document tabs (filename only,
    like Plaza's tabs: drag to reorder, `×` to close). A **+** button at the
    right end of the tab row opens a chat-session-style **workspace file
    explorer** for the Plaza workspace, where an existing `.md` file can be
    opened or a new document created;
  - a **selection toolbar** that pops up near selected text in the editor
    (heading selector, B/I/U/S, lists, quote, code, undo/redo);
  - a **Tiptap Markdown editor** in the main area;
  - the editing page stays horizontally centered in the space left of Plaza's
    right-side panel and moves smoothly with the panel's open/hide transition;
  - **Plaza's shared search palette**, opened with **Ctrl+Enter** (or
    Meta+Enter on macOS). It searches entities and Cards registered by all
    Plaza views (KGD Cards, KGV entities/classes, Workbench Cards) with
    **All / Entities / Cards / Classes** filters;
  - a right-side editor panel starting below the document tabs bar, ordered
    **Card data (Markdown source) → Metadata (collapsible) → Relationships &
    properties (collapsible)**;
- **Tiptap v3** loaded from pinned esm.sh ESM URLs, including
  `@tiptap/markdown`, so the editor body is parsed from and serialized back to
  Markdown.
- **Plaza font-scale aware:** KGD UI text sizes follow Plaza's Appearance →
  Font size setting.
- **Built-in ontology classes** (`src/client.graph.js`) with class hierarchy
  and ranked search. Entities are derived from the Markdown files in the
  Plaza workspace (their frontmatter supplies label, IRI, aliases, classes,
  and description).
- **Plaza-level workspace:** KGD no longer has a working-directory setting. It
  inherits the workspace from Plaza settings and uses its root as the documents
  workspace. The sample workspace contains the former mock entities
  (Knowledge graph, Ontology, Ada Lovelace, …) as 14 Markdown files.
- **Relationships from document references.** Each document has one entity;
  a `dsh-doc://` link to another document is a directed relationship
  (`from -> to`). Multiple mentions collapse to one relationship. Self
  references and references to missing documents are reported separately.
  Class references (`dsh-class://`) are labels only and do not create document
  references in the legacy document graph, but are recorded as Card
  relationships. `dsh-card://` and `dsh-entity://` links also become Card
  relationships.
- **Card identity.** Each document file carries a Plaza-generated `cardId`
  (`CD` + numeric serial). KGD registers its document Cards and ontology
  classes in `plaza.shared`; other views can search them, and KGD can search
  Cards/entities registered by KGV and Workbench.
- **File persistence.** Create, read, update, and delete operate on `.md` files
  in the Plaza workspace through the Host `/api/kgd` route. Editing updates the
  in-memory workspace and marks the tab unsaved; **Ctrl+S** (Cmd+S on macOS)
  writes the active document to its `.md` file. There is no background
  autosave. Open tabs, tab order, and active file are kept in Plaza's per-tab
  record; closing a tab leaves its file in the workspace, and deletion is in
  the right panel.
- A Host-side Plaza provider with a `transform(data) -> corpora` summary for
  agent integrations, plus the `/api/kgd` file API.

## Usage

1. Install **dsh-plaza** and enable it.
2. Install this bundle (`@local/dsh-kgd`) from this directory.
3. Open Plaza and choose **+ → Ontology Documents**.
4. A new tab uses the workspace configured in **Plaza settings**, which in the
   sample workspace contains the 14 former mock entities as Markdown files.
   Click **+** at the right end of the tab row to open the workspace file
   explorer. It shows the workspace path, a filter field, and the `.md` files
   as a tree-style list;
   click a file to open it as a tab. Click **New document** in the explorer
   header, enter a name, and press **Create** (or Enter) to create and open a
   new file. Drag a tab left/right to reorder it; click its `×` to close the
   tab while keeping its file. Delete a file from the right-side panel. Select
   text in the editor to pop up the formatting toolbar.
5. Edit the document and press **Ctrl+S** (Cmd+S on macOS) to write it to its
   Markdown file. Unsaved tabs show a dot.
6. In the editor, press **Ctrl+Enter** to open Plaza's shared search. Use
   **↑/↓**, **Enter**, and **Esc**; filter with **All / Entities / Cards /
   Classes**. Results include KGD document Cards, KGV entities/classes, and
   Workbench Cards.
7. Open the right-side editor panel to see the Card data (Markdown source), the
   collapsible **Metadata** section, and
   the collapsible **Relationships & properties** section (references,
   backlinks, Card relationships, workspace/graph stats). Collapse the panel
   with Plaza's header editor toggle or reopen it from the collapsed
   right-edge **Editor** rail, or use Plaza's header panel toggle.
8. Click a `dsh-doc://` link inside a document to open its file. A link to a
   missing file is reported as missing.

## Document and reference model

Each entity document is one Markdown file `<id>.md` in the Plaza workspace:

```md
---
id: "knowledge-graph"
cardId: "CD00000001"
label: "Knowledge graph"
iri: "https://example.org/ontology#knowledgeGraph"
aliases: ["KG"]
classes: ["concept"]
description: "A graph of entities and relationships described by an ontology."
createdAt: "2026-01-01T00:00:00.000Z"
updatedAt: "2026-01-01T00:00:00.000Z"
---
# Knowledge graph

…
```

The filename (without `.md`) is the document/entity id; `label` is the editable
display title. `iri`, `aliases`, `classes`, and `description` populate the
entity metadata and the Ctrl+Enter entity search. Frontmatter values are JSON
literals. The editor edits only the Markdown body; saving reattaches the
frontmatter.

The Plaza record for the tab keeps UI state and a mirror of the file-derived
workspace:

```js
{
  schemaVersion: 2,
  workspaceId: "/abs/path/to/plaza-example-workspace",
  documents: { "knowledge-graph": { /* parsed file */ } },
  documentOrder: ["knowledge-graph", "ontology", "…"],
  activeDocumentId: "knowledge-graph"
}
```

`documentOrder` lists the **open tabs**; `documents` mirrors all Markdown files
in the workspace so search, references, and the Host transform see closed
files too. The Markdown files are the source of truth.

Reference syntax in the Markdown body:

```markdown
[Knowledge graph](dsh-doc://knowledge-graph)   document reference (relationship)
[Person](dsh-class://person)                  class reference (not a relationship)
```

The graph editor displays a document reference as a link with the entity's
label; the target is the entity/document id. Deleting a document removes its
document node; other documents keep their links, which then appear as
unresolved references.

## Ontology classes and graph database

The built-in ontology classes live in `src/client.graph.js`:

- classes `Thing`, `Agent`, `Person`, `Organization`, `Artifact`, `Software`,
  `Document`, `Concept`, `Process` with `superClassId` links;
- class hierarchy resolution and ranked, case-insensitive search over labels,
  aliases, ids, IRIs, class labels, superclasses, and descriptions;
- **entities are not hard-coded**: they are built from the Plaza workspace's
  Markdown files (frontmatter supplies label, IRI, aliases, classes, and
  description).

The interface returned by `createMockGraphDatabase()` is:

| Method | Purpose |
|---|---|
| `getEntity(id)` / `getClass(id)` | Look up one entity or class. |
| `listEntities()` / `listClasses()` | Sorted lists for search and metadata. |
| `entityClasses(id)` | Direct class plus its ancestors. |
| `classAncestors(id)` | Parent chain. |
| `search(query, { kinds, limit })` | Ranked entity/class search. |
| `stats()` | Entity and class counts. |

To replace it, keep the same method shape or adapt the view; `client.js` only
uses `getEntity`, `entityClasses`, `stats`, and `search`.

## Requirements and constraints

- DeepSeek Harness `0.3.0-rc.2` (declared as `^0.3.0-rc.2`).
- The `dsh-plaza` plugin installed and enabled.
- The Web GUI.
- Host filesystem access to the workspace configured in Plaza settings.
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

The Node tests cover the file helpers, ontology classes, ranked search,
document model, Markdown-reference extraction, relationship computation,
Tiptap configuration and insertion content, the Host transform/provider/file
API, and the Client provider registration. Browser/Tiptap rendering is not
covered by the Node harness; see
[`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

The document tests read Markdown files from `PLAZA_WORKSPACE` when set, and
otherwise from `../../assets/plaza-example-workspace`.

## Documentation

- [`AGENTS.md`](AGENTS.md) — shared context and hard-won DSH constraints.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — module boundaries and data flow.
- [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md) — debug loop, tests, manual checklist.
- [`docs/requirements/REQ-0.md`](docs/requirements/REQ-0.md) — current requirements.
- [`docs/requirements/ARCHIVE.md`](docs/requirements/ARCHIVE.md) — retired/superseded requirement records.
- [`docs/requirements/REQ-1.md`](docs/requirements/REQ-1.md) — Tiptap editor and document model.
- [`docs/requirements/REQ-2.md`](docs/requirements/REQ-2.md) — Ctrl+Enter search context menu.
- [`docs/requirements/REQ-3.md`](docs/requirements/REQ-3.md) — graph database/classes.
- [`docs/requirements/REQ-4.md`](docs/requirements/REQ-4.md) — document-reference relationships.
- [`docs/requirements/REQ-5.md`](docs/requirements/REQ-5.md) — open class/ontology-constraint requirements.
- [`docs/requirements/REQ-16.md`](docs/requirements/REQ-16.md) — file-backed documents and the Host file API.
- [`docs/requirements/REQ-18.md`](docs/requirements/REQ-18.md) — selection-popup formatting toolbar.
- [`docs/requirements/REQ-20.md`](docs/requirements/REQ-20.md) — open-tabs model and tab close; workspace explorer for opening and creating documents.
- [`docs/requirements/REQ-21.md`](docs/requirements/REQ-21.md) — right panel starts below the document tabs bar.
- [`docs/requirements/REQ-22.md`](docs/requirements/REQ-22.md) — follow Plaza's font-size setting.
- [`docs/requirements/REQ-23.md`](docs/requirements/REQ-23.md) — Card identity, shared context/search, and right-panel layout.
- [`docs/requirements/REQ-24.md`](docs/requirements/REQ-24.md) — chat-session-style workspace file explorer from the tab-row + button.
- [`docs/requirements/REQ-25.md`](docs/requirements/REQ-25.md) — inherit the Plaza workspace; remove KGD's own working directory.
- [`docs/requirements/REQ-26.md`](docs/requirements/REQ-26.md) — document editing region centers beside and follows the Plaza right panel.
- [`docs/requirements/REQ-27.md`](docs/requirements/REQ-27.md) — manual Ctrl+S saving instead of autosave.

## Known limitations

- Ontology **classes** are still built-in in `src/client.graph.js`; entities are
  file-backed. There is no live SPARQL endpoint.
- The Plaza workspace is enumerated as flat `.md` files (no recursive
  subdirectories). External file edits are picked up after reloading the Plaza
  page.
- There is no unsaved-changes prompt when closing a tab or reloading; unsaved
  edits stay only in the browser session and are discarded on reload.
- Frontmatter values are expected to be JSON literals for unambiguous parsing.
- There is no class document, class hierarchy editor, or validation of
  ontology-level constraints yet; that is the subject of REQ-5.
- The Markdown editor supports the StarterKit subset: headings H1–H3,
  paragraphs, bold/italic/underline/strike, bulleted/ordered lists,
  blockquotes, inline and fenced code, horizontal rules, and links. Tables,
  images, task lists, and raw HTML are not preserved yet; unsupported
  constructs may be normalized when a document is edited.
- One file per entity id (the filename without `.md` is the entity/document
  id).
- Tiptap is loaded from a CDN at runtime, so the first editor open needs
  network access.
- The UI text is English; plugin display metadata is English and Simplified
  Chinese.

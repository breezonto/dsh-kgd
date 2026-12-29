# dsh-kgd — Wiki

See [Plaza terminology](../../dsh-plaza/docs/TERMINOLOGY.md) for shared terms
such as **Plaza tab**, **editor panel**, and **Card id**.

## FAQ

**What is the Ontology Documents data view?**
It is KGD's data view in Plaza. Each document is a Markdown file in the Plaza
workspace, edited with Tiptap, and represented as a Plaza Card.

**Where are my documents stored?**
As flat `<id>.md` files at the root of the **Plaza workspace** (Settings →
Workspace). Non-Markdown files and subdirectories are ignored by KGD. External
file edits are picked up after reloading the Plaza page.

**How do I open or create a document?**
Click **Open Plaza**, click **+**, and choose **Ontology Documents**. In the
document tab row, **+** opens the workspace file explorer. Choose a file to
open it, or use **New document** in the explorer header to create one.

**How do I save?**
Edits update the in-memory workspace and mark the tab dirty (a dot). Press
**Ctrl+S** (Cmd+S on macOS) to write the active document. There is no
background autosave. Closing a tab or reloading without saving discards the
unsaved edit.

**What is the difference between `×` and Delete document?**
**×** closes a document tab but keeps its file. **Delete document** in the
right-side editor panel removes the file. It is the only file-deletion path.

**How do Cards and relationships work?**
Each Markdown file carries a Plaza-generated `cardId` in frontmatter. KGD
registers its document Cards and ontology classes in `plaza.shared`, so other
data views can search them. A `dsh-doc://<id>` link between existing documents
creates a directed document relationship; backlinks are shown in the editor
panel. `dsh-class://` links are class labels, not document relationships;
`dsh-card://` and `dsh-entity://` links are recorded as Card relationships.

**Why does a link to another document not open?**
`dsh-doc://` links open an existing file. A link to a missing document is
reported as missing; KGD does not create a file from a link. Create it in the
workspace file explorer first.

**How does Ctrl+Enter search work?**
KGD opens Plaza's shared search palette. It searches Cards and entities/classes
registered by all data views, with **All / Entities / Cards / Classes** filters.
The KGD adapter inserts a document, class, Card, or entity reference depending
on the result.

**Where do ontology classes come from?**
They are built into `src/client.graph.js` (`Thing`, `Agent`, `Person`,
`Organization`, `Artifact`, `Software`, `Document`, `Concept`, `Process`).
Entities are derived from the workspace Markdown files, not hard-coded.

**What does the Host transform produce?**
`kgdTransform` summarizes the workspace documents and their document
relationships, and includes each document body truncated to 4000 characters.
It is exposed through Plaza's `transform(data) → corpora` contract.

## Known limitations

- Ontology classes are built-in; there is no live ontology or SPARQL endpoint.
- Files are flat at the workspace root; subdirectories are not enumerated.
- There is no unsaved-changes prompt on tab close or reload.
- Frontmatter values must be JSON literals.
- Class documents, hierarchy editing, and ontology-level validation are still
  open (see [`requirements/REQ-0.md`](requirements/REQ-0.md)).
- The Tiptap StarterKit Markdown subset excludes tables, images, task lists,
  and raw HTML; unsupported constructs may be normalized on edit.
- Tiptap loads from esm.sh at runtime, so the first editor open needs network
  access.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| "No Markdown files in the Plaza workspace" | The Plaza workspace is empty or points to the wrong folder. Set it in Plaza **Settings → Workspace**. |
| Editor stays on "Loading…" | Tiptap CDN modules could not load. Check the network and console, then use **Retry**. |
| Edits disappear after reload | The document was not saved with **Ctrl+S**. Save before closing or reloading. |
| A document is missing from the explorer | It is not a flat `.md` file at the workspace root, or the Plaza page has not been reloaded after an external edit. |
| Card not found in shared search | The KGD tab is not registered, or its shared-context source was pruned when the tab closed. Reopen the document. |
| "Missing link" notice | The `dsh-doc://` target has no file in the current Plaza workspace. |
| Right-side editor panel covers the document tabs | KGD reports its tab-row height through `registerPanelInset`; recompose KGD and hard-refresh the Plaza page. |

## Glossary

- **Document** — one `<id>.md` file in the Plaza workspace. Its filename stem is
  the document id and entity id.
- **Frontmatter** — the JSON-literal metadata block at the top of a document
  (`label`, `iri`, `aliases`, `classes`, `description`, `cardId`, timestamps).
- **Reference** — a Markdown link using a `dsh-` protocol.
- **Relationship** — a directed edge from one document to an existing document
  extracted from `dsh-doc://` references.
- **Card** — the Plaza envelope for a document (`ontology-document`), with
  metadata, relationships, and `data.markdown`.
- **Dirty document** — a document whose in-memory Markdown differs from its
  saved file; shown by a dot on its document tab.
- **Workspace file explorer** — the modal opened from the document tab row's
  **+**, listing the Plaza workspace's Markdown files.
- **`plaza.shared`** — Plaza's session-scoped shared context registry used to
  publish KGD Cards and classes.
- **`kgdTransform`** — the Host transform that renders the workspace as
  LLM-readable corpora.

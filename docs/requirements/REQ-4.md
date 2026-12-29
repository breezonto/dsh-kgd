# REQ-4 — Relationships from document references

> **Current scope note.** Only `dsh-doc://` links to existing documents create
> document relationships. `dsh-class://` links are labels, not relationships;
> `dsh-card://` and `dsh-entity://` links are recorded as Card relationships
> ([REQ-23](REQ-23.md)). A link to a target with no document is reported as
> missing; KGD does not create a document from a link.

## Summary

A document reference to another document creates a directed relationship;
relationships are computed from Markdown links and shown per document.

## Motivation

The graph is document-centric: each document represents an entity, so a link
from one document to another is evidence of a relationship between those
entities. Writers should not need a separate relationship editor.

## Behavior

- The Markdown body uses:
  - `[Label](dsh-doc://<entity-id>)` — document reference;
  - `[Label](dsh-class://<class-id>)` — class label (not a relationship).
- For each document, `buildRelationships` extracts unique `dsh-doc://` targets.
- An edge `{ from, to }` is created when:
  - `to` is different from `from` (self-references are reported separately);
  - the target document exists in the workspace.
- Multiple links to the same target collapse to one edge.
- Per-document views:
  - **References** — outgoing targets (including unresolved ones, marked);
  - **Backlinks** — documents that link to this document.
- Links to ids with no document are reported as `unresolved`, not as edges.
- Class links are excluded from edges, unresolved targets, and backlinks.
- The editor panel lists the related documents, their reference/backlink
  counts, and opens them on click.
- Clicking a `dsh-doc://` link in the editor opens that document. If the target
  entity exists in the graph database but has no document yet, a document is
  created and activated.
- Deleting a document removes its node; other documents retain their Markdown
  links, which become unresolved references until a document exists again.
- The Host `kgdTransform` summary reports document relationships for agent
  corpora and includes bounded document bodies (4000 characters per document).

## Design notes / constraints

- Reference extraction strips fenced and inline code before scanning so
  examples in code blocks do not create relationships.
- Markdown links with optional titles (`[x](dsh-doc://id "title")`) are
  accepted. Autolink angle-bracket forms are also recognized by extraction.
- Ids are URL-encoded in hrefs and decoded when parsed.
- Relationship computation is pure and unit-tested.
- The relationship direction is the link direction (source document → target
  document). Backlinks are the reverse index.

## Acceptance criteria

- [x] A document link to another document creates an edge.
- [x] Multiple mentions collapse to one edge.
- [x] Self references do not create edges.
- [x] Links to missing documents are unresolved, not edges.
- [x] Class links do not create relationships.
- [x] References and backlinks are visible and navigable.
- [x] Counts update as Markdown content changes.
- [x] Host transform includes document relationships.
- [x] Unit tests cover seed relationships, class links, unresolved, and self
      references.

## Status

done

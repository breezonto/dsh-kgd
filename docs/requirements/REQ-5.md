# REQ-5 — Class and ontology-level constraints (unresolved)

## Summary

The representation and validation of classes and ontology-level constraints is
not resolved yet. This document records the current behavior, the open
questions, and proposed future increments. It is intentionally a requirements
document, not an implementation.

## Motivation

The plugin already uses an ontology-shaped mock (classes, hierarchy, entity
types) and lets authors insert class labels. However, the original request
states that class and ontology-level constraints are not yet resolved. Treating
a class as an entity document, or enforcing OWL/SHACL-like constraints, needs
product and semantic decisions that should not be hidden inside the current
editor prototype.

## Current behavior (what exists)

- The mock graph database defines classes with `superClassId` links and
  entities with `classIds`.
- Class search is available in the Ctrl+Enter palette.
- Selecting a class inserts `[Class label](dsh-class://<class-id>)` into the
  Markdown body.
- Class references:
  - are displayed as labels/links in the editor;
  - are **not** documents;
  - do **not** create document relationships;
  - do **not** constrain what a document may contain.
- The right panel shows the bound entity's direct class and its ancestors as
  chips.
- No class document, class hierarchy editor, property/domain/range editor, or
  ontology axiom/shape representation exists yet.

## Open questions

1. **Is a class also a document/entity?**
   - Option A: classes are entities with documents and metadata
     `{ kind: 'class', classId }`; they can carry descriptions, subclass
     links, and constraints.
   - Option B: classes remain a separate graph vocabulary and are only
     referenced from documents (`dsh-class://`).
   - Option C: a class document is a special entity document with a distinct
     editor mode. Which option fits the intended authoring experience?
2. **Where is the ontology stored and versioned?**
   - Per document frontmatter, a dedicated ontology document, the mock graph
     database, or an external TBox file (RDF/OWL/Turtle)?
   - Who owns the canonical ontology when two workspaces use the same class?
3. **How are constraints represented?**
   - SHACL shapes? OWL restrictions/axioms? A small custom schema?
   - YAML/JSON frontmatter on a document, a separate "ontology" document,
     graph-database records, or an external file?
   - Which constraint kinds are in scope first: allowed classes for an
     entity, required/forbidden references, cardinality, property value types,
     or only documentation-level constraints?
4. **How do constraints bind to documents?**
   - Through `entityId`/class membership, per-document metadata, or explicit
     document-to-class links?
   - Are constraints inherited through the class hierarchy?
5. **When and how is validation reported?**
   - Live in the editor (Tiptap decorations), on save, or on an explicit
     **Validate** action?
   - Should a violation block saving, or only warn?
   - Where should the diagnostics appear (document panel, inline markers,
     relationship panel)?
6. **What is the relationship between class references and document
   relationships?**
   - Should `instanceOf`, `subClassOf`, `domain`, and `range` become typed
     relationship edges?
   - Should a class link ever create a relationship to a class document?
7. **Import/export and namespaces**
   - How do prefixes/IRIs map when importing RDF/OWL/SHACL?
   - Should class links use compact names, full IRIs, or a prefix manager?
8. **Migration**
   - Existing workspaces store `dsh-class://` links. What happens if a class
     later becomes a document? (Suggest: keep the URI stable and resolve the
     same id to a document, without rewriting every link.)

## Proposed increments (not implemented)

- **REQ-6 (proposal)** — Class documents and class hierarchy.
  Decide Option A/B/C above; add class metadata, subclass links, and navigation.
- **REQ-7 (proposal)** — Constraint representation and validation.
  Choose SHACL-like or custom frontmatter constraints; add validation timing,
  diagnostics, and tests.
- **REQ-8 (proposal)** — Typed relationship edges.
  Add types (instanceOf, references, domain/range) while preserving the current
  document-reference edge as the untyped default.

## Design notes / constraints

- Do not implement constraint enforcement in the current prototype without
  resolving the questions above.
- Keep class references and document references distinct in the data model so
  a future class-document decision can be made without rewriting existing
  Markdown.
- The mock graph database's class hierarchy is a useful test bed, but it is not
  an OWL reasoner.
- Any future representation must remain round-trippable through Tiptap's
  Markdown serializer and the document-reference extractor.

## Acceptance criteria for this requirements task

- [x] Current class behavior is documented.
- [x] The unresolved representation questions are listed.
- [x] No enforcement or class-document model is implemented prematurely.
- [x] The UI and docs point out that ontology-level constraints are not yet
      enforced.

## Status

Open — requirements capture only; design decision pending.

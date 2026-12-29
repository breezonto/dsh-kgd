# REQ-3 — Mock graph database for entity retrieval

> **Historical record.** [REQ-16](REQ-16.md) moved the mock
> entities/documents out of source into the shared Plaza workspace, and the
> in-source `MOCK_ENTITIES` / `DOCUMENT_SEEDS` lists were removed. The current
> `src/client.graph.js` keeps the ontology classes and the graph-database
> factory; entities are derived from files.

## Summary

Provide a local mock graph database with entities, classes, hierarchy, aliases,
descriptions, seed documents, and ranked search, behind a small replaceable
interface.

## Motivation

The graph store is not available yet. A mock lets the editor, the Ctrl+Enter
search, document binding, and relationships be built and tested now without
committing to a database or ontology transport.

## Behavior

- `src/client.graph.js` exports `createMockGraphDatabase()` and default data
  (`MOCK_CLASSES`, `MOCK_ENTITIES`, `DOCUMENT_SEEDS`).
- The default data includes:
  - the class hierarchy
    `Thing ← Agent ← Person/Organization`,
    `Thing ← Artifact ← Software/Document`,
    `Thing ← Concept`, `Thing ← Process`;
  - entities for knowledge-graph concepts, DSH plugins, and historical
    computing figures;
  - aliases (for example `DSH`, `KG`, `RDF`, `W3C`, `Augusta Ada King`);
  - descriptions and direct classes.
- Lookup:
  - `getEntity(id)` returns `{ kind, id, iri, label, aliases, classIds,
    classLabels, description }` or `null`.
  - `getClass(id)` returns the class with its `superClassId`/`superClassLabel`.
  - `entityClasses(id)` returns the direct class plus ancestor classes.
- Search:
  - case-insensitive, whitespace-normalized, accent-insensitive;
  - multi-token queries require all tokens somewhere in the candidate;
  - ranked by exact label, label prefix, label substring, aliases, id, IRI,
    class labels, superclass, and description;
  - supports `kinds` filtering and a bounded `limit` (max 200).
- Seed documents are defined next to the mock data so the initial workspace
  exercises the relationship rules. Seeds whose entity id is absent are
  skipped.
- The rest of the plugin calls only this interface. A real graph store can
  replace it by matching the shape.

## Design notes / constraints

- The chunk is pure: no DOM, no React, no dynamic import.
- Entity/class lists are copied on read so UI code cannot mutate the database.
- A custom dataset can be injected for tests or a future adapter.
- Search is in-memory and small; it is not a SPARQL evaluator.

## Acceptance criteria

- [x] Mock entities and classes are available.
- [x] Entity/class lookup and class hierarchy work.
- [x] Search matches labels, aliases, ids, class labels, and descriptions.
- [x] Search supports kinds and limits.
- [x] Seed documents cover the core entities.
- [x] Unit tests cover the data, search, and custom dataset injection.
- [x] The view can be pointed at a different dataset without changing the UI.

## Status

done

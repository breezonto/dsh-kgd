---
id: "knowledge-graph"
cardId: "CD35558790"
label: "Knowledge graph"
iri: "https://example.org/ontology#knowledgeGraph"
aliases: ["KG"]
classes: ["concept"]
description: "A graph of entities and relationships described by an ontology."
createdAt: "2026-12-23T02:16:11.130Z"
updatedAt: "2026-12-23T02:16:11.130Z"
---
# Knowledge graph

A **knowledge graph** represents information as [Entity](dsh-doc://entity) and [Relationship](dsh-doc://relationship) records. Its shape is described by an [Ontology](dsh-doc://ontology), and its data model follows the [Resource Description Framework](dsh-doc://rdf).

The graph is not a separate database here: each entity's document is a node, and a link to another document is a relationship.

## Working with documents

- Press **Ctrl+Enter** in a document to search for an entity or class.
- Inserting an entity label links to that entity's document.
- Inserting a class label records a class reference, not a document relationship.

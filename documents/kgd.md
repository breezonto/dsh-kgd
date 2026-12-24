---
id: "kgd"
cardId: "CD59428142"
label: "Ontology Documents"
iri: "https://example.org/ontology#ontologyDocuments"
aliases: ["dsh-kgd","Ontology Documents view"]
classes: ["software"]
description: "This plugin: a Tiptap Markdown editor backed by a mock graph database."
createdAt: "2026-12-23T02:16:11.130Z"
updatedAt: "2026-12-23T02:16:11.130Z"
---
# Ontology Documents

**Ontology Documents** is a DSH plugin that edits Markdown documents describing graph entities.

- Each document is bound to one entity from a mock graph database.
- The Markdown body is the document's text content.
- A document link (`dsh-doc://…`) to another document creates a relationship between their entities.
- Press **Ctrl+Enter** to search entities and classes and insert their labels.

Implementation notes live in [DeepSeek Harness](dsh-doc://deepseek-harness), [Plaza](dsh-doc://plaza), and [Tiptap](dsh-doc://tiptap). The model is grounded in the [Knowledge graph](dsh-doc://knowledge-graph) and [Ontology](dsh-doc://ontology).

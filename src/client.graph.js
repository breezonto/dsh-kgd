/**
 * dsh-kgd — `client.graph.js` (package-local chunk).
 *
 * The mock graph database. It is deliberately small and pure: the rest of the
 * view only talks to the `GraphDatabase` shape returned by
 * `createMockGraphDatabase()` (lookup, class hierarchy, and ranked search), so
 * a real SPARQL/RDF store can replace this chunk later without touching the
 * editor or the document model.
 *
 * The seed documents are also defined here because they refer to this
 * ontology's entities; `client.documents.js` turns them into the initial
 * Plaza record.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-kgd',
  chunk: 'client.graph.js',
  factory(require) {
    const BASE_IRI = 'https://example.org/ontology#'

    const MOCK_CLASSES = [
      {
        id: 'thing',
        iri: `${BASE_IRI}Thing`,
        label: 'Thing',
        description: 'The root of the mock ontology.',
        superClassId: null,
      },
      {
        id: 'agent',
        iri: `${BASE_IRI}Agent`,
        label: 'Agent',
        description: 'An entity that can act.',
        superClassId: 'thing',
      },
      {
        id: 'person',
        iri: `${BASE_IRI}Person`,
        label: 'Person',
        description: 'A human agent.',
        superClassId: 'agent',
      },
      {
        id: 'organization',
        iri: `${BASE_IRI}Organization`,
        label: 'Organization',
        description: 'A group of people acting together.',
        superClassId: 'agent',
      },
      {
        id: 'artifact',
        iri: `${BASE_IRI}Artifact`,
        label: 'Artifact',
        description: 'A thing made or used by agents.',
        superClassId: 'thing',
      },
      {
        id: 'software',
        iri: `${BASE_IRI}Software`,
        label: 'Software',
        description: 'Executable code or a software library.',
        superClassId: 'artifact',
      },
      {
        id: 'document',
        iri: `${BASE_IRI}Document`,
        label: 'Document',
        description: 'A Markdown document that describes an entity.',
        superClassId: 'artifact',
      },
      {
        id: 'concept',
        iri: `${BASE_IRI}Concept`,
        label: 'Concept',
        description: 'An abstract idea.',
        superClassId: 'thing',
      },
      {
        id: 'process',
        iri: `${BASE_IRI}Process`,
        label: 'Process',
        description: 'A sequence of activities.',
        superClassId: 'thing',
      },
    ]

    const MOCK_ENTITIES = [
      {
        id: 'knowledge-graph',
        iri: `${BASE_IRI}knowledgeGraph`,
        label: 'Knowledge graph',
        aliases: ['KG'],
        classIds: ['concept'],
        description: 'A graph of entities and relationships described by an ontology.',
      },
      {
        id: 'ontology',
        iri: `${BASE_IRI}ontology`,
        label: 'Ontology',
        aliases: ['vocabulary', 'schema'],
        classIds: ['concept'],
        description: 'An explicit specification of classes, properties, and constraints.',
      },
      {
        id: 'entity',
        iri: `${BASE_IRI}entity`,
        label: 'Entity',
        aliases: ['instance', 'resource'],
        classIds: ['concept'],
        description: 'A thing described by a document and linked by relationships.',
      },
      {
        id: 'relationship',
        iri: `${BASE_IRI}relationship`,
        label: 'Relationship',
        aliases: ['edge', 'link'],
        classIds: ['concept'],
        description: 'A typed connection from one entity to another.',
      },
      {
        id: 'rdf',
        iri: `${BASE_IRI}resourceDescriptionFramework`,
        label: 'Resource Description Framework',
        aliases: ['RDF'],
        classIds: ['concept'],
        description: 'A graph data model made of subject-predicate-object triples.',
      },
      {
        id: 'deepseek-harness',
        iri: `${BASE_IRI}deepseekHarness`,
        label: 'DeepSeek Harness',
        aliases: ['DSH'],
        classIds: ['software'],
        description: 'The harness that hosts DSH plugins and the Web GUI.',
      },
      {
        id: 'plaza',
        iri: `${BASE_IRI}plaza`,
        label: 'Plaza',
        aliases: ['dsh-plaza'],
        classIds: ['software'],
        description: 'The data-view router and persistence layer for DSH plugins.',
      },
      {
        id: 'tiptap',
        iri: `${BASE_IRI}tiptap`,
        label: 'Tiptap',
        aliases: ['Tiptap editor'],
        classIds: ['software'],
        description: 'A headless rich-text editor framework built on ProseMirror.',
      },
      {
        id: 'kgd',
        iri: `${BASE_IRI}ontologyDocuments`,
        label: 'Ontology Documents',
        aliases: ['dsh-kgd', 'Ontology Documents view'],
        classIds: ['software'],
        description: 'This plugin: a Tiptap Markdown editor backed by a mock graph database.',
      },
      {
        id: 'ada-lovelace',
        iri: `${BASE_IRI}adaLovelace`,
        label: 'Ada Lovelace',
        aliases: ['Augusta Ada King'],
        classIds: ['person'],
        description: 'Mathematician who wrote an algorithm for the Analytical Engine.',
      },
      {
        id: 'charles-babbage',
        iri: `${BASE_IRI}charlesBabbage`,
        label: 'Charles Babbage',
        aliases: [],
        classIds: ['person'],
        description: 'Engineer who designed the Analytical Engine.',
      },
      {
        id: 'analytical-engine',
        iri: `${BASE_IRI}analyticalEngine`,
        label: 'Analytical Engine',
        aliases: [],
        classIds: ['artifact'],
        description: 'A proposed mechanical general-purpose computer.',
      },
      {
        id: 'w3c',
        iri: `${BASE_IRI}w3c`,
        label: 'World Wide Web Consortium',
        aliases: ['W3C'],
        classIds: ['organization'],
        description: 'Standards body for the Web, including RDF and OWL.',
      },
      {
        id: 'owl',
        iri: `${BASE_IRI}webOntologyLanguage`,
        label: 'Web Ontology Language',
        aliases: ['OWL'],
        classIds: ['concept'],
        description: 'An ontology language for the Semantic Web.',
      },
    ]

    /**
     * Initial documents for the mock graph. Only the `dsh-doc://` links become
     * relationships; the `dsh-class://` links are class references.
     */
    const DOCUMENT_SEEDS = [
      {
        entityId: 'knowledge-graph',
        markdown: `# Knowledge graph

A **knowledge graph** represents information as [Entity](dsh-doc://entity) and [Relationship](dsh-doc://relationship) records. Its shape is described by an [Ontology](dsh-doc://ontology), and its data model follows the [Resource Description Framework](dsh-doc://rdf).

The graph is not a separate database here: each entity's document is a node, and a link to another document is a relationship.

## Working with documents

- Press **Ctrl+Enter** in a document to search for an entity or class.
- Inserting an entity label links to that entity's document.
- Inserting a class label records a class reference, not a document relationship.
`,
      },
      {
        entityId: 'ontology',
        markdown: `# Ontology

An **ontology** is an explicit description of the classes, properties, and constraints that give a [Knowledge graph](dsh-doc://knowledge-graph) its meaning.

It defines what an [Entity](dsh-doc://entity) can be and how [Relationship](dsh-doc://relationship) edges may connect entities. In this mock ontology, [Person](dsh-class://person) is a subclass of [Agent](dsh-class://agent), and [Software](dsh-class://software) is a subclass of [Artifact](dsh-class://artifact).
`,
      },
      {
        entityId: 'deepseek-harness',
        markdown: `# DeepSeek Harness

**DeepSeek Harness** (DSH) is the application that loads plugins and hosts the Web GUI. This documents view is a DSH plugin; it runs inside [Plaza](dsh-doc://plaza) and uses [Tiptap](dsh-doc://tiptap) for editing.

The graph this view exposes is described by the [Ontology](dsh-doc://ontology). The plugin itself is documented in [Ontology Documents](dsh-doc://kgd).
`,
      },
      {
        entityId: 'plaza',
        markdown: `# Plaza

**Plaza** is a DSH base plugin that routes data views. Dependent plugins register a tab, a canvas, and an editor; Plaza persists each tab's record across sessions.

This view is registered as a Plaza provider by [Ontology Documents](dsh-doc://kgd). Plaza is hosted by [DeepSeek Harness](dsh-doc://deepseek-harness).
`,
      },
      {
        entityId: 'tiptap',
        markdown: `# Tiptap

**Tiptap** is a headless editor framework built on ProseMirror. This plugin uses Tiptap for the document body and round-trips it as Markdown.

The plugin runs in [DeepSeek Harness](dsh-doc://deepseek-harness) and [Plaza](dsh-doc://plaza). Its provider is [Ontology Documents](dsh-doc://kgd).
`,
      },
      {
        entityId: 'kgd',
        markdown: `# Ontology Documents

**Ontology Documents** is a DSH plugin that edits Markdown documents describing graph entities.

- Each document is bound to one entity from a mock graph database.
- The Markdown body is the document's text content.
- A document link (\`dsh-doc://…\`) to another document creates a relationship between their entities.
- Press **Ctrl+Enter** to search entities and classes and insert their labels.

Implementation notes live in [DeepSeek Harness](dsh-doc://deepseek-harness), [Plaza](dsh-doc://plaza), and [Tiptap](dsh-doc://tiptap). The model is grounded in the [Knowledge graph](dsh-doc://knowledge-graph) and [Ontology](dsh-doc://ontology).
`,
      },
      {
        entityId: 'entity',
        markdown: `# Entity

An **entity** is a node in a [Knowledge graph](dsh-doc://knowledge-graph). In this view every entity can have a document; the document describes the entity and its Markdown body is shown in the editor.

Entities are connected by [Relationship](dsh-doc://relationship) records. The set of allowed entity kinds is defined by the [Ontology](dsh-doc://ontology).
`,
      },
      {
        entityId: 'relationship',
        markdown: `# Relationship

A **relationship** is a typed connection between two [Entity](dsh-doc://entity) records. In this prototype a relationship exists when one document links to another document.

The relationship belongs to the [Knowledge graph](dsh-doc://knowledge-graph) and derives its meaning from the [Ontology](dsh-doc://ontology).
`,
      },
      {
        entityId: 'rdf',
        markdown: `# Resource Description Framework

**RDF** is a graph data model built from subject-predicate-object triples. It is a natural implementation target for the mock graph database behind this editor and for a [Knowledge graph](dsh-doc://knowledge-graph).

The predicates and constraints of an RDF graph are described by an [Ontology](dsh-doc://ontology).
`,
      },
    ]

    function fold(value) {
      return String(value ?? '')
        .normalize('NFKD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\s+/g, ' ')
        .trim()
    }

    function copyList(list) {
      return Array.isArray(list) ? [...list] : []
    }

    function scoreCandidate(fields, query) {
      const q = fold(query)
      if (q === '') return { score: 0, matchedField: null }
      const tokens = q.split(' ').filter(Boolean)
      const combined = fields.map((field) => fold(field.text)).join(' ')
      if (!tokens.every((token) => combined.includes(token))) return null

      let best = -1
      let matchedField = null
      for (const field of fields) {
        const text = fold(field.text)
        if (text === '') continue
        let score = -1
        if (text === q) score = field.weight + 1000
        else if (text.startsWith(q)) score = field.weight + 600
        else if (text.includes(q)) score = field.weight + 300
        else if (tokens.every((token) => text.includes(token))) score = field.weight + 100
        if (score > best) {
          best = score
          matchedField = field.name
        }
      }
      return { score: best < 0 ? 1 : best, matchedField }
    }

    function compareLabels(a, b) {
      return String(a.label).localeCompare(String(b.label))
    }

    /**
     * Build a graph database over the supplied entities and classes. Omitted
     * arguments use the mock ontology, which keeps the browser and tests on the
     * same data while still allowing another dataset to be injected.
     */
    function createMockGraphDatabase(options = {}) {
      const classList = Array.isArray(options.classes) ? options.classes : MOCK_CLASSES
      const entityList = Array.isArray(options.entities) ? options.entities : MOCK_ENTITIES
      const classes = new Map()
      const entities = new Map()
      for (const item of classList) {
        if (item !== null && typeof item === 'object' && typeof item.id === 'string') classes.set(item.id, item)
      }
      for (const item of entityList) {
        if (item !== null && typeof item === 'object' && typeof item.id === 'string') entities.set(item.id, item)
      }

      function classLabel(id) {
        return classes.get(id)?.label ?? String(id ?? '')
      }

      function classAncestors(id) {
        const out = []
        const seen = new Set([id])
        let current = classes.get(id)
        while (current && typeof current.superClassId === 'string' && current.superClassId !== '') {
          const parent = classes.get(current.superClassId)
          if (!parent || seen.has(parent.id)) break
          seen.add(parent.id)
          out.push(parent)
          current = parent
        }
        return out
      }

      function classObject(item) {
        if (!item) return null
        const parent = typeof item.superClassId === 'string' ? classes.get(item.superClassId) : null
        return {
          kind: 'class',
          id: item.id,
          iri: item.iri ?? '',
          label: item.label ?? item.id,
          description: item.description ?? '',
          superClassId: item.superClassId ?? null,
          superClassLabel: parent ? (parent.label ?? parent.id) : null,
        }
      }

      function entityClassItems(id) {
        const entity = entities.get(id)
        if (!entity) return []
        const seen = new Set()
        const out = []
        for (const classId of copyList(entity.classIds)) {
          for (const item of [classes.get(classId), ...classAncestors(classId)]) {
            if (!item || seen.has(item.id)) continue
            seen.add(item.id)
            out.push(item)
          }
        }
        return out
      }

      function entityObject(item) {
        if (!item) return null
        const classItems = entityClassItems(item.id)
        return {
          kind: 'entity',
          id: item.id,
          iri: item.iri ?? '',
          label: item.label ?? item.id,
          aliases: copyList(item.aliases),
          classIds: copyList(item.classIds),
          classLabels: classItems.map((cls) => cls.label ?? cls.id),
          description: item.description ?? '',
        }
      }

      function getEntity(id) {
        return entityObject(entities.get(String(id ?? '')))
      }

      function getClass(id) {
        return classObject(classes.get(String(id ?? '')))
      }

      function listEntities() {
        return [...entities.values()].map(entityObject).sort(compareLabels)
      }

      function listClasses() {
        return [...classes.values()].map(classObject).sort(compareLabels)
      }

      function entityClasses(id) {
        return entityClassItems(id).map(classObject)
      }

      function search(query, options = {}) {
        const q = String(query ?? '')
        const kindSet = new Set(Array.isArray(options.kinds) && options.kinds.length > 0 ? options.kinds : ['entity', 'class'])
        const rawLimit = Number(options.limit)
        const limit = Number.isFinite(rawLimit) && rawLimit > 0 ? Math.min(Math.floor(rawLimit), 200) : 50
        const results = []

        if (kindSet.has('entity')) {
          for (const item of entities.values()) {
            const entity = entityObject(item)
            const hit = scoreCandidate([
              { name: 'label', text: entity.label, weight: 900 },
              { name: 'alias', text: entity.aliases.join(' '), weight: 700 },
              { name: 'id', text: entity.id, weight: 500 },
              { name: 'iri', text: entity.iri, weight: 300 },
              { name: 'class', text: entity.classLabels.join(' '), weight: 260 },
              { name: 'description', text: entity.description, weight: 120 },
            ], q)
            if (hit !== null) results.push({ ...entity, score: hit.score, matchedField: hit.matchedField })
          }
        }

        if (kindSet.has('class')) {
          for (const item of classes.values()) {
            const cls = classObject(item)
            const hit = scoreCandidate([
              { name: 'label', text: cls.label, weight: 900 },
              { name: 'id', text: cls.id, weight: 500 },
              { name: 'iri', text: cls.iri, weight: 300 },
              { name: 'description', text: cls.description, weight: 120 },
              { name: 'superclass', text: cls.superClassLabel ?? '', weight: 200 },
            ], q)
            if (hit !== null) results.push({ ...cls, score: hit.score, matchedField: hit.matchedField })
          }
        }

        const isBlank = fold(q) === ''
        results.sort((a, b) => {
          if (!isBlank && b.score !== a.score) return b.score - a.score
          if (a.kind !== b.kind) return a.kind === 'entity' ? -1 : 1
          const byLabel = compareLabels(a, b)
          if (byLabel !== 0) return byLabel
          return String(a.id).localeCompare(String(b.id))
        })
        return results.slice(0, limit)
      }

      function stats() {
        return {
          entities: entities.size,
          classes: classes.size,
          documents: DOCUMENT_SEEDS.length,
        }
      }

      return {
        baseIri: BASE_IRI,
        getEntity,
        getClass,
        listEntities,
        listClasses,
        entityClasses,
        classAncestors: (id) => classAncestors(id).map(classObject),
        classLabel,
        search,
        stats,
      }
    }

    const DEFAULT_DB = createMockGraphDatabase()

    return {
      BASE_IRI,
      MOCK_CLASSES,
      MOCK_ENTITIES,
      DOCUMENT_SEEDS,
      createMockGraphDatabase,
      DEFAULT_DB,
    }
  },
})

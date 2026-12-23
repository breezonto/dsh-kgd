/**
 * dsh-kgd — `client.graph.js` (package-local chunk).
 *
 * The built-in ontology classes and graph-database factory. Entities are
 * supplied from the Markdown files in the working directory. The database is
 * deliberately small and pure: the rest of the view only talks to the
 * `GraphDatabase` shape returned by
 * `createMockGraphDatabase()` (lookup, class hierarchy, and ranked search), so
 * a real SPARQL/RDF store can replace this chunk later without touching the
 * editor or the document model.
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
     * entities start empty (the working-directory files supply them); omitted
     * classes use the built-in ontology classes.
     */
    function createMockGraphDatabase(options = {}) {
      const classList = Array.isArray(options.classes) ? options.classes : MOCK_CLASSES
      const entityList = Array.isArray(options.entities) ? options.entities : []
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
      createMockGraphDatabase,
      DEFAULT_DB,
    }
  },
})

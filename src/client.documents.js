/**
 * dsh-kgd — `client.documents.js` (package-local chunk).
 *
 * The document model plus the reference/relationship rules. This chunk is pure:
 * no DOM, no React, no dynamic import. Each document is bound to one entity
 * (`doc.entityId`); its Markdown body is `doc.markdown`. `documentCard()`
 * projects a document into the shared Plaza Card envelope.
 *
 * Reference syntax in the Markdown body:
 *   [Entity label](dsh-doc://<entity-id>)    -> points at another document
 *   [Class label](dsh-class://<class-id>)    -> class reference, not a document
 *   [Card label](dsh-card://<card-id>)       -> points at a Card (CD identifier)
 *   [Entity label](dsh-entity://<entity-id>) -> points at a shared entity
 *
 * A `dsh-doc://` link to another document is what creates a directed
 * relationship in `buildRelationships()`.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-kgd',
  chunk: 'client.documents.js',
  factory(require) {
    const WORKSPACE_SCHEMA_VERSION = 1
    const DOC_LINK_PROTOCOL = 'dsh-doc'
    const CLASS_LINK_PROTOCOL = 'dsh-class'
    const CARD_LINK_PROTOCOL = 'dsh-card'
    const ENTITY_LINK_PROTOCOL = 'dsh-entity'

    function isoNow(now) {
      if (typeof now === 'string' && now !== '') return now
      if (now instanceof Date) return now.toISOString()
      if (typeof now === 'number' && Number.isFinite(now)) return new Date(now).toISOString()
      return new Date().toISOString()
    }

    function createWorkspaceId(now) {
      const stamp = Number.isFinite(Number(now)) ? Number(now) : Date.now()
      const random = Math.random().toString(36).slice(2, 10)
      return `ws-${stamp.toString(36)}-${random}`
    }

    function referenceHref(kind, id) {
      const protocol = kind === 'class'
        ? CLASS_LINK_PROTOCOL
        : kind === 'card'
          ? CARD_LINK_PROTOCOL
          : kind === 'entity'
            ? ENTITY_LINK_PROTOCOL
            : DOC_LINK_PROTOCOL
      return `${protocol}://${encodeURIComponent(String(id ?? ''))}`
    }

    function parseReferenceHref(href) {
      const text = String(href ?? '')
      const match = /^(dsh-doc|dsh-class|dsh-card|dsh-entity):\/\/(.+)$/.exec(text)
      if (match === null) return null
      let id = match[2]
      try {
        id = decodeURIComponent(id)
      } catch (error) {
        // Keep the raw id if the link is malformed.
      }
      const kind = match[1] === CLASS_LINK_PROTOCOL
        ? 'class'
        : match[1] === CARD_LINK_PROTOCOL
          ? 'card'
          : match[1] === ENTITY_LINK_PROTOCOL
            ? 'entity'
            : 'document'
      return { kind, id }
    }

    function referenceKind(protocol) {
      if (protocol === CLASS_LINK_PROTOCOL) return 'class'
      if (protocol === CARD_LINK_PROTOCOL) return 'card'
      if (protocol === ENTITY_LINK_PROTOCOL) return 'entity'
      return 'document'
    }

    /** Remove fenced and inline code so link-like examples do not count. */
    function stripCodeFences(markdown) {
      return String(markdown ?? '')
        .replace(/```[\s\S]*?```/g, ' ')
        .replace(/~~~[\s\S]*?~~~/g, ' ')
        .replace(/`[^`\n]*`/g, ' ')
    }

    /**
     * Extract unique reference links from a Markdown body. Only the target
     * protocol matters; the visible label is not needed for relationships.
     */
    function extractReferences(markdown) {
      const text = stripCodeFences(markdown)
      const found = []
      const seen = new Set()
      const remember = (kind, rawId) => {
        let id = rawId
        try {
          id = decodeURIComponent(rawId)
        } catch (error) {
          // Keep the raw id.
        }
        const key = `${kind}\u0000${id}`
        if (seen.has(key)) return
        seen.add(key)
        found.push({
          kind,
          id,
          href: referenceHref(kind, id),
        })
      }

      const markdownLink = /\]\(\s*(dsh-doc|dsh-class|dsh-card|dsh-entity):\/\/([^)\s]+)(?:\s+"[^"]*")?\s*\)/g
      let match
      while ((match = markdownLink.exec(text)) !== null) {
        remember(referenceKind(match[1]), match[2])
      }

      const autolink = /<((?:dsh-doc|dsh-class|dsh-card|dsh-entity):\/\/[^>\s]+)>/g
      while ((match = autolink.exec(text)) !== null) {
        const parsed = parseReferenceHref(match[1])
        if (parsed !== null) remember(parsed.kind, parsed.id)
      }
      return found
    }

    function normalizeDocument(value, fallbackNow) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
      const entityId = typeof value.entityId === 'string' && value.entityId !== ''
        ? value.entityId
        : (typeof value.id === 'string' ? value.id : '')
      const id = typeof value.id === 'string' && value.id !== '' ? value.id : entityId
      if (id === '') return null
      const now = isoNow(fallbackNow)
      const meta = normalizeDocumentMeta(value.meta)
      const document = {
        id,
        entityId: entityId !== '' ? entityId : id,
        title: typeof value.title === 'string' && value.title.trim() !== '' ? value.title : id,
        markdown: typeof value.markdown === 'string' ? value.markdown : '',
        createdAt: typeof value.createdAt === 'string' && value.createdAt !== '' ? value.createdAt : now,
        updatedAt: typeof value.updatedAt === 'string' && value.updatedAt !== '' ? value.updatedAt : now,
      }
      if (meta !== null) document.meta = meta
      return document
    }

    function normalizeWorkspace(value, options = {}) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
      const rawDocuments = value.documents
      if (rawDocuments === undefined || rawDocuments === null) return null
      if (typeof rawDocuments !== 'object') return null

      const documents = {}
      const entries = Array.isArray(rawDocuments)
        ? rawDocuments.map((doc) => [doc?.id, doc])
        : Object.entries(rawDocuments)
      for (const [key, raw] of entries) {
        const doc = normalizeDocument(raw, options.now)
        if (doc === null) continue
        documents[doc.id] = doc
      }

      const rawOrder = Array.isArray(value.documentOrder) ? value.documentOrder : []
      const order = []
      const seen = new Set()
      for (const id of rawOrder) {
        if (typeof id !== 'string' || documents[id] === undefined || seen.has(id)) continue
        seen.add(id)
        order.push(id)
      }
      for (const id of Object.keys(documents)) {
        if (seen.has(id)) continue
        seen.add(id)
        order.push(id)
      }

      const workspaceId = typeof value.workspaceId === 'string' && value.workspaceId !== ''
        ? value.workspaceId
        : (typeof options.workspaceId === 'string' && options.workspaceId !== ''
          ? options.workspaceId
          : 'ws-legacy')
      const activeDocumentId = typeof value.activeDocumentId === 'string'
        && documents[value.activeDocumentId] !== undefined
        ? value.activeDocumentId
        : (order[0] ?? null)

      const workingDirectory = typeof value.workingDirectory === 'string' && value.workingDirectory !== ''
        ? value.workingDirectory
        : null
      const workspace = {
        schemaVersion: WORKSPACE_SCHEMA_VERSION,
        workspaceId,
        documents,
        documentOrder: order,
        activeDocumentId,
      }
      if (workingDirectory !== null) workspace.workingDirectory = workingDirectory
      return workspace
    }

    function stringList(value) {
      return Array.isArray(value)
        ? value.filter((item) => typeof item === 'string' && item !== '')
        : []
    }

    function normalizeDocumentMeta(value) {
      if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
      const cardId = typeof value.cardId === 'string' ? value.cardId.trim() : ''
      const iri = typeof value.iri === 'string' ? value.iri : ''
      const aliases = stringList(value.aliases)
      const classIds = Array.isArray(value.classIds)
        ? stringList(value.classIds)
        : stringList(value.classes)
      const description = typeof value.description === 'string' ? value.description : ''
      if (cardId === '' && iri === '' && aliases.length === 0 && classIds.length === 0 && description === '') return null
      return {
        ...(cardId !== '' ? { cardId } : {}),
        iri,
        aliases,
        classIds,
        description,
      }
    }

    /**
     * Parse a leading YAML-like frontmatter block. Values are written as JSON
     * literals by the serializer; plain scalars remain readable as fallback.
     */
    function parseFrontmatter(text) {
      const source = String(text ?? '').replace(/\r\n/g, '\n')
      if (!source.startsWith('---\n')) return { data: {}, body: source }
      const lines = source.split('\n')
      const end = lines.indexOf('---', 1)
      if (end < 0) return { data: {}, body: source }
      const data = {}
      for (const line of lines.slice(1, end)) {
        const trimmed = line.trim()
        if (trimmed === '' || trimmed.startsWith('#')) continue
        const split = line.indexOf(':')
        if (split <= 0) continue
        const key = line.slice(0, split).trim()
        const raw = line.slice(split + 1).trim()
        if (key === '') continue
        if (raw === '') {
          data[key] = ''
          continue
        }
        try {
          data[key] = JSON.parse(raw)
        } catch (error) {
          data[key] = raw
        }
      }
      const bodyLines = lines.slice(end + 1)
      if (bodyLines.length > 0 && bodyLines[0] === '') bodyLines.shift()
      return { data, body: bodyLines.join('\n') }
    }

    /** Normalize a user or file-provided name to a flat Markdown file id. */
    function normalizeDocumentFileId(value) {
      const raw = String(value ?? '').trim().replace(/^.*[\\/]/, '').replace(/\.md$/i, '')
      return raw.replace(/[^A-Za-z0-9 _.-]+/g, '-').replace(/^[- .]+|[- .]+$/g, '')
    }

    function documentFileName(doc) {
      return `${normalizeDocumentFileId(doc?.id)}.md`
    }

    /** Build a document from a Markdown file's name and contents. */
    function documentFromFile(name, text, options = {}) {
      const id = normalizeDocumentFileId(name)
      if (id === '') return null
      const { data, body } = parseFrontmatter(text)
      const label = typeof data.label === 'string' && data.label.trim() !== '' ? data.label.trim() : id
      const meta = normalizeDocumentMeta({
        cardId: data.cardId,
        iri: data.iri,
        aliases: data.aliases,
        classIds: Array.isArray(data.classes) ? data.classes : data.classIds,
        description: data.description,
      })
      const now = isoNow(options.now)
      const updatedAt = typeof data.updatedAt === 'string' && data.updatedAt !== ''
        ? data.updatedAt
        : (typeof options.mtimeMs === 'number' && Number.isFinite(options.mtimeMs)
          ? new Date(options.mtimeMs).toISOString()
          : now)
      const createdAt = typeof data.createdAt === 'string' && data.createdAt !== ''
        ? data.createdAt
        : updatedAt
      const document = {
        id,
        entityId: id,
        title: label,
        markdown: body,
        createdAt,
        updatedAt,
      }
      if (meta !== null) document.meta = meta
      return document
    }

    /** Serialize a document to its Markdown file content (frontmatter + body). */
    function documentFileContent(doc) {
      const meta = normalizeDocumentMeta(doc?.meta)
      const data = {
        id: doc?.id ?? '',
      }
      if (meta?.cardId) data.cardId = meta.cardId
      data.label = doc?.title ?? ''
      data.iri = meta?.iri ?? ''
      data.aliases = meta?.aliases ?? []
      data.classes = meta?.classIds ?? []
      data.description = meta?.description ?? ''
      data.createdAt = doc?.createdAt ?? ''
      data.updatedAt = doc?.updatedAt ?? ''
      const lines = ['---']
      for (const [key, value] of Object.entries(data)) {
        lines.push(`${key}: ${JSON.stringify(value ?? '')}`)
      }
      lines.push('---', '')
      return lines.join('\n') + (typeof doc?.markdown === 'string' ? doc.markdown : '')
    }

    /** Add a new Markdown document and make it the active one. */
    function addDocument(workspace, input, now) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      if (input === null || typeof input !== 'object') return workspace
      const id = normalizeDocumentFileId(input.id)
      if (id === '' || workspace.documents?.[id] !== undefined) return workspace
      const meta = normalizeDocumentMeta(input.meta)
      const stamp = isoNow(now)
      const document = {
        id,
        entityId: id,
        title: typeof input.title === 'string' && input.title.trim() !== '' ? input.title.trim() : id,
        markdown: typeof input.markdown === 'string' ? input.markdown : '',
        createdAt: stamp,
        updatedAt: stamp,
      }
      if (meta !== null) document.meta = meta
      return {
        ...workspace,
        documents: { ...(workspace.documents ?? {}), [id]: document },
        documentOrder: [...(workspace.documentOrder ?? []), id],
        activeDocumentId: id,
      }
    }

    function createDocumentFromEntity(entity, options = {}) {
      if (entity === null || typeof entity !== 'object' || typeof entity.id !== 'string' || entity.id === '') {
        return null
      }
      const now = isoNow(options.now)
      const label = typeof entity.label === 'string' && entity.label !== '' ? entity.label : entity.id
      const description = typeof entity.description === 'string' ? entity.description.trim() : ''
      const defaultMarkdown = `# ${label}\n\n${description !== '' ? `${description}\n` : ''}`
      return {
        id: entity.id,
        entityId: entity.id,
        title: label,
        markdown: typeof options.markdown === 'string' ? options.markdown : defaultMarkdown,
        createdAt: now,
        updatedAt: now,
      }
    }

    /**
     * Build the first workspace from the mock graph's seed documents. Seeds for
     * entities that do not exist in the database are ignored.
     */
    function seedWorkspace(db, seeds, options = {}) {
      const now = isoNow(options.now)
      const workspaceId = typeof options.workspaceId === 'string' && options.workspaceId !== ''
        ? options.workspaceId
        : createWorkspaceId(options.now)
      const documents = {}
      const documentOrder = []
      const list = Array.isArray(seeds) ? seeds : []
      for (const seed of list) {
        if (seed === null || typeof seed !== 'object') continue
        const entityId = typeof seed.entityId === 'string' ? seed.entityId : ''
        if (entityId === '' || documents[entityId] !== undefined) continue
        const entity = typeof db?.getEntity === 'function' ? db.getEntity(entityId) : null
        if (entity === null) continue
        const doc = createDocumentFromEntity(entity, {
          now,
          markdown: typeof seed.markdown === 'string' ? seed.markdown : undefined,
        })
        if (doc === null) continue
        documents[doc.id] = doc
        documentOrder.push(doc.id)
      }
      return {
        schemaVersion: WORKSPACE_SCHEMA_VERSION,
        workspaceId,
        documents,
        documentOrder,
        activeDocumentId: documentOrder[0] ?? null,
      }
    }

    /** Create the entity's document if needed, without changing the active one. */
    function ensureDocument(workspace, entity, now) {
      if (workspace === null || typeof workspace !== 'object') {
        return { workspace, doc: null, created: false }
      }
      if (entity === null || typeof entity !== 'object' || typeof entity.id !== 'string') {
        return { workspace, doc: null, created: false }
      }
      const existing = workspace.documents?.[entity.id]
      if (existing !== undefined) return { workspace, doc: existing, created: false }
      const doc = createDocumentFromEntity(entity, { now })
      if (doc === null) return { workspace, doc: null, created: false }
      const next = {
        ...workspace,
        documents: { ...workspace.documents, [doc.id]: doc },
        documentOrder: [...(workspace.documentOrder ?? []), doc.id],
        activeDocumentId: workspace.activeDocumentId ?? doc.id,
      }
      return { workspace: next, doc, created: true }
    }

    function activateDocument(workspace, id) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      if (typeof id !== 'string' || workspace.documents?.[id] === undefined) return workspace
      const order = Array.isArray(workspace.documentOrder) ? workspace.documentOrder : []
      const open = order.includes(id)
      if (open && workspace.activeDocumentId === id) return workspace
      return {
        ...workspace,
        documentOrder: open ? order : [...order, id],
        activeDocumentId: id,
      }
    }

    /** Close a document tab while leaving its file in the working directory. */
    function closeDocument(workspace, id) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      if (workspace.documents?.[id] === undefined) return workspace
      const order = Array.isArray(workspace.documentOrder) ? workspace.documentOrder : []
      const index = order.indexOf(id)
      if (index < 0) return workspace
      const nextOrder = order.filter((docId) => docId !== id)
      let activeDocumentId = workspace.activeDocumentId
      if (activeDocumentId === id) {
        activeDocumentId = nextOrder[Math.min(Math.max(index, 0), nextOrder.length - 1)] ?? null
      }
      return { ...workspace, documentOrder: nextOrder, activeDocumentId }
    }

    function openOrCreateDocument(workspace, entity, now) {
      const result = ensureDocument(workspace, entity, now)
      if (result.doc === null) return result
      return {
        ...result,
        workspace: activateDocument(result.workspace, result.doc.id),
      }
    }

    function renameDocument(workspace, id, title, now) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      const doc = workspace.documents?.[id]
      const nextTitle = String(title ?? '').trim()
      if (doc === undefined || nextTitle === '' || nextTitle === doc.title) return workspace
      return {
        ...workspace,
        documents: {
          ...workspace.documents,
          [id]: { ...doc, title: nextTitle, updatedAt: isoNow(now) },
        },
      }
    }

    function setDocumentMarkdown(workspace, id, markdown, now) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      const doc = workspace.documents?.[id]
      if (doc === undefined || typeof markdown !== 'string') return workspace
      if (doc.markdown === markdown) return workspace
      return {
        ...workspace,
        documents: {
          ...workspace.documents,
          [id]: { ...doc, markdown, updatedAt: isoNow(now) },
        },
      }
    }

    function deleteDocument(workspace, id) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      if (workspace.documents?.[id] === undefined) return workspace
      const documents = { ...workspace.documents }
      delete documents[id]
      const order = (workspace.documentOrder ?? []).filter((docId) => docId !== id)
      let activeDocumentId = workspace.activeDocumentId
      if (activeDocumentId === id) {
        const index = (workspace.documentOrder ?? []).indexOf(id)
        activeDocumentId = order[Math.min(Math.max(index, 0), order.length - 1)] ?? null
      }
      return {
        ...workspace,
        documents,
        documentOrder: order,
        activeDocumentId,
      }
    }

    function reorderDocument(workspace, sourceId, targetId, after) {
      if (workspace === null || typeof workspace !== 'object') return workspace
      if (typeof sourceId !== 'string' || typeof targetId !== 'string' || sourceId === targetId) return workspace
      const baseOrder = Array.isArray(workspace.documentOrder)
        ? workspace.documentOrder
        : Object.keys(workspace.documents ?? {})
      if (!baseOrder.includes(sourceId) || !baseOrder.includes(targetId)) return workspace
      const order = [...baseOrder]
      order.splice(order.indexOf(sourceId), 1)
      order.splice(order.indexOf(targetId) + (after ? 1 : 0), 0, sourceId)
      if (order.every((id, index) => id === baseOrder[index])) return workspace
      return { ...workspace, documentOrder: order }
    }

    /**
     * Compute the document relationship graph. Edges come only from
     * `dsh-doc://` references to documents that exist in the workspace.
     * Self-references and links to missing documents are reported separately.
     */
    function buildRelationships(workspace) {
      const documents = workspace?.documents ?? {}
      const order = []
      const seenOrder = new Set()
      for (const id of Array.isArray(workspace?.documentOrder) ? workspace.documentOrder : []) {
        if (documents[id] === undefined || seenOrder.has(id)) continue
        seenOrder.add(id)
        order.push(id)
      }
      for (const id of Object.keys(documents)) {
        if (seenOrder.has(id)) continue
        order.push(id)
      }
      const outgoing = {}
      const incoming = {}
      const edges = []
      const unresolved = []
      const selfReferences = []
      const seenEdges = new Set()
      const seenUnresolved = new Set()
      const seenSelf = new Set()

      for (const id of order) {
        const doc = documents[id]
        if (doc === undefined) continue
        const targets = new Set()
        for (const ref of extractReferences(doc.markdown)) {
          if (ref.kind !== 'document') continue
          if (ref.id === id) {
            if (!seenSelf.has(id)) {
              seenSelf.add(id)
              selfReferences.push({ from: id, to: id })
            }
            continue
          }
          targets.add(ref.id)
        }
        outgoing[id] = [...targets]
        for (const target of targets) {
          if (documents[target] === undefined) {
            const key = `${id}\u0000${target}`
            if (!seenUnresolved.has(key)) {
              seenUnresolved.add(key)
              unresolved.push({ from: id, to: target })
            }
            continue
          }
          const key = `${id}\u0000${target}`
          if (seenEdges.has(key)) continue
          seenEdges.add(key)
          edges.push({ from: id, to: target })
          if (incoming[target] === undefined) incoming[target] = []
          incoming[target].push(id)
        }
      }

      return { edges, outgoing, incoming, unresolved, selfReferences }
    }

    function listDocuments(workspace) {
      const documents = workspace?.documents ?? {}
      const order = Array.isArray(workspace?.documentOrder) ? workspace.documentOrder : Object.keys(documents)
      return order.map((id) => documents[id]).filter((doc) => doc !== undefined)
    }

    function documentCardRelationships(workspace, doc) {
      const documents = workspace?.documents ?? {}
      const relationships = []
      if (doc === null || typeof doc !== 'object') return relationships
      for (const ref of extractReferences(doc.markdown)) {
        if (ref.kind === 'document') {
          const target = documents[ref.id]
          const targetCardId = target?.meta?.cardId
          if (typeof targetCardId !== 'string' || targetCardId === '') continue
          relationships.push({
            id: `kgd:${doc.id}:doc:${ref.id}`,
            predicate: 'dsh:references',
            target: {
              kind: 'card',
              id: targetCardId,
              ...(typeof target.title === 'string' && target.title !== '' ? { label: target.title } : {}),
            },
          })
          continue
        }
        if (ref.kind === 'card') {
          relationships.push({
            id: `kgd:${doc.id}:card:${ref.id}`,
            predicate: 'dsh:references',
            target: { kind: 'card', id: ref.id },
          })
          continue
        }
        if (ref.kind === 'class') {
          relationships.push({
            id: `kgd:${doc.id}:class:${ref.id}`,
            predicate: 'rdf:type',
            target: { kind: 'entity', id: ref.id },
          })
          continue
        }
        if (ref.kind === 'entity') {
          relationships.push({
            id: `kgd:${doc.id}:entity:${ref.id}`,
            predicate: 'dsh:references',
            target: { kind: 'entity', id: ref.id },
          })
        }
      }
      return relationships
    }

    function documentCard(doc, workspace) {
      if (doc === null || typeof doc !== 'object' || typeof doc.meta?.cardId !== 'string' || doc.meta.cardId === '') {
        return null
      }
      const meta = doc.meta
      return {
        id: meta.cardId,
        metadata: {
          schemaVersion: 1,
          cardType: 'ontology-document',
          label: typeof doc.title === 'string' && doc.title !== '' ? doc.title : doc.id,
          entityId: doc.entityId,
          iri: meta.iri ?? '',
          aliases: meta.aliases ?? [],
          classes: meta.classIds ?? [],
          description: meta.description ?? '',
          file: documentFileName(doc),
          createdAt: doc.createdAt,
          updatedAt: doc.updatedAt,
          externalIds: {},
        },
        relationships: documentCardRelationships(workspace, doc),
        data: { markdown: doc.markdown },
      }
    }

    function listDocumentCards(workspace) {
      const documents = workspace?.documents ?? {}
      const cards = []
      for (const doc of Object.values(documents)) {
        const card = documentCard(doc, workspace)
        if (card !== null) cards.push(card)
      }
      cards.sort((left, right) => String(left.metadata.label).localeCompare(String(right.metadata.label)))
      return cards
    }

    return {
      WORKSPACE_SCHEMA_VERSION,
      DOC_LINK_PROTOCOL,
      CLASS_LINK_PROTOCOL,
      CARD_LINK_PROTOCOL,
      ENTITY_LINK_PROTOCOL,
      isoNow,
      createWorkspaceId,
      referenceHref,
      parseReferenceHref,
      referenceKind,
      stripCodeFences,
      extractReferences,
      normalizeDocument,
      normalizeWorkspace,
      parseFrontmatter,
      normalizeDocumentFileId,
      documentFileName,
      documentFromFile,
      documentFileContent,
      addDocument,
      createDocumentFromEntity,
      seedWorkspace,
      ensureDocument,
      activateDocument,
      closeDocument,
      openOrCreateDocument,
      renameDocument,
      setDocumentMarkdown,
      deleteDocument,
      reorderDocument,
      buildRelationships,
      listDocuments,
      documentCardRelationships,
      documentCard,
      listDocumentCards,
    }
  },
})

/**
 * dsh-kgd — `client.documents.js` (package-local chunk).
 *
 * The document model plus the reference/relationship rules. This chunk is pure:
 * no DOM, no React, no dynamic import. Each document is bound to one entity
 * (`doc.entityId`); its Markdown body is `doc.markdown`.
 *
 * Reference syntax in the Markdown body:
 *   [Entity label](dsh-doc://<entity-id>)    -> points at another document
 *   [Class label](dsh-class://<class-id>)    -> class reference, not a document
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
      const protocol = kind === 'class' ? CLASS_LINK_PROTOCOL : DOC_LINK_PROTOCOL
      return `${protocol}://${encodeURIComponent(String(id ?? ''))}`
    }

    function parseReferenceHref(href) {
      const text = String(href ?? '')
      const match = /^(dsh-doc|dsh-class):\/\/(.+)$/.exec(text)
      if (match === null) return null
      let id = match[2]
      try {
        id = decodeURIComponent(id)
      } catch (error) {
        // Keep the raw id if the link is malformed.
      }
      return { kind: match[1] === CLASS_LINK_PROTOCOL ? 'class' : 'document', id }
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
          href: kind === 'class' ? referenceHref('class', id) : referenceHref('document', id),
        })
      }

      const markdownLink = /\]\(\s*(dsh-doc|dsh-class):\/\/([^)\s]+)(?:\s+"[^"]*")?\s*\)/g
      let match
      while ((match = markdownLink.exec(text)) !== null) {
        remember(match[1] === CLASS_LINK_PROTOCOL ? 'class' : 'document', match[2])
      }

      const autolink = /<((?:dsh-doc|dsh-class):\/\/[^>\s]+)>/g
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
      return {
        id,
        entityId: entityId !== '' ? entityId : id,
        title: typeof value.title === 'string' && value.title.trim() !== '' ? value.title : id,
        markdown: typeof value.markdown === 'string' ? value.markdown : '',
        createdAt: typeof value.createdAt === 'string' && value.createdAt !== '' ? value.createdAt : now,
        updatedAt: typeof value.updatedAt === 'string' && value.updatedAt !== '' ? value.updatedAt : now,
      }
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

      return {
        schemaVersion: WORKSPACE_SCHEMA_VERSION,
        workspaceId,
        documents,
        documentOrder: order,
        activeDocumentId,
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
      if (workspace.activeDocumentId === id) return workspace
      return { ...workspace, activeDocumentId: id }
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
      const order = Array.isArray(workspace?.documentOrder) ? workspace.documentOrder : Object.keys(documents)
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

    return {
      WORKSPACE_SCHEMA_VERSION,
      DOC_LINK_PROTOCOL,
      CLASS_LINK_PROTOCOL,
      isoNow,
      createWorkspaceId,
      referenceHref,
      parseReferenceHref,
      stripCodeFences,
      extractReferences,
      normalizeDocument,
      normalizeWorkspace,
      createDocumentFromEntity,
      seedWorkspace,
      ensureDocument,
      activateDocument,
      openOrCreateDocument,
      renameDocument,
      setDocumentMarkdown,
      deleteDocument,
      reorderDocument,
      buildRelationships,
      listDocuments,
    }
  },
})

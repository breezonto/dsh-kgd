/**
 * dsh-kgd — Host half.
 *
 * Registers the `kgd` Plaza provider so Plaza accepts this provider's tabs
 * (its Host-side `sanitizeTab` validates tab provider ids against this
 * registry) and exposes an LLM-readable summary through the
 * `transform(data) -> corpora` contract.
 *
 * The editor itself is the Client module in `src/client.js`; the mock graph
 * database is the pure chunk `src/client.graph.js`. The Host only needs a
 * summary of the persisted workspace record.
 */

export const inject = ['plaza']

const PROVIDER_ID = 'kgd'
const PROVIDER_LABEL = 'Ontology Documents'
const PROVIDER_DESCRIPTION = 'Edit Markdown documents describing graph entities with Tiptap. Each document is bound to an entity from a mock graph database; Ctrl+Enter searches entities and classes, and document references create relationships.'
const MAX_BODY_CHARS = 4000

function documentsOf(record) {
  const data = record !== null && typeof record === 'object' ? record : {}
  const documents = data.documents
  if (documents === null || typeof documents !== 'object' || Array.isArray(documents)) return []
  const order = Array.isArray(data.documentOrder) ? data.documentOrder : Object.keys(documents)
  const out = []
  const seen = new Set()
  for (const id of order) {
    if (typeof id !== 'string' || seen.has(id)) continue
    const doc = documents[id]
    if (doc === null || typeof doc !== 'object') continue
    seen.add(id)
    out.push({
      id,
      title: typeof doc.title === 'string' && doc.title !== '' ? doc.title : id,
      entityId: typeof doc.entityId === 'string' && doc.entityId !== '' ? doc.entityId : id,
      markdown: typeof doc.markdown === 'string' ? doc.markdown : '',
    })
  }
  return out
}

function documentTargets(markdown) {
  const text = String(markdown ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
  const targets = []
  const seen = new Set()
  const link = /\]\(\s*dsh-doc:\/\/([^)\s]+)(?:\s+"[^"]*")?\s*\)/g
  let match
  while ((match = link.exec(text)) !== null) {
    let id = match[1]
    try {
      id = decodeURIComponent(id)
    } catch (error) {
      // Keep the raw id.
    }
    if (seen.has(id)) continue
    seen.add(id)
    targets.push(id)
  }
  const autolink = /<dsh-doc:\/\/([^>\s]+)>/g
  while ((match = autolink.exec(text)) !== null) {
    let id = match[1]
    try {
      id = decodeURIComponent(id)
    } catch (error) {
      // Keep the raw id.
    }
    if (seen.has(id)) continue
    seen.add(id)
    targets.push(id)
  }
  return targets
}

/**
 * Turn a persisted workspace into an LLM-readable corpora summary. It lists
 * each document and the documents it references, then includes each Markdown
 * body (bounded to MAX_BODY_CHARS per document).
 */
export function kgdTransform(record) {
  const docs = documentsOf(record)
  if (docs.length === 0) return 'Ontology documents workspace (no documents).'
  const byId = new Map(docs.map((doc) => [doc.id, doc]))
  const edges = []
  for (const doc of docs) {
    for (const target of documentTargets(doc.markdown)) {
      if (target === doc.id || !byId.has(target)) continue
      edges.push({ from: doc.id, to: target })
    }
  }
  const lines = [
    `Ontology documents workspace: ${docs.length} documents, ${edges.length} document relationships.`,
    'Documents:',
  ]
  for (const doc of docs) {
    const targets = documentTargets(doc.markdown).filter((target) => target !== doc.id && byId.has(target))
    lines.push(`- ${doc.title} (entity ${doc.entityId})${targets.length > 0 ? ` -> ${targets.join(', ')}` : ''}`)
  }
  lines.push('', 'Document bodies:')
  for (const doc of docs) {
    const body = doc.markdown.length > MAX_BODY_CHARS
      ? `${doc.markdown.slice(0, MAX_BODY_CHARS)}\n\n… (truncated)`
      : doc.markdown
    lines.push('', `### ${doc.title} (${doc.entityId})`, '', body)
  }
  return lines.join('\n')
}

export function apply(ctx) {
  const dispose = ctx.plaza.registerProvider({
    id: PROVIDER_ID,
    label: PROVIDER_LABEL,
    description: PROVIDER_DESCRIPTION,
    transform: kgdTransform,
  })
  ctx.effect(() => dispose, 'kgd: plaza provider')
}

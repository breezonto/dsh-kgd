import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule } from './harness/load-chunk.mjs'

const graph = loadModule('client.graph.js')
const documents = loadModule('client.documents.js')
const db = graph.createMockGraphDatabase()
const NOW = '2026-01-01T00:00:00.000Z'

function seed() {
  return documents.seedWorkspace(db, graph.DOCUMENT_SEEDS, {
    now: NOW,
    workspaceId: 'ws-test',
  })
}

test('seeds documents from the mock graph', () => {
  const workspace = seed()
  assert.equal(workspace.schemaVersion, 1)
  assert.equal(workspace.workspaceId, 'ws-test')
  assert.equal(workspace.documentOrder.length, graph.DOCUMENT_SEEDS.length)
  assert.equal(workspace.activeDocumentId, 'knowledge-graph')
  const doc = workspace.documents['knowledge-graph']
  assert.equal(doc.entityId, 'knowledge-graph')
  assert.equal(doc.title, 'Knowledge graph')
  assert.equal(doc.createdAt, NOW)
  assert.ok(doc.markdown.startsWith('# Knowledge graph'))
  assert.equal(documents.normalizeWorkspace(null), null)
})

test('workspace normalization round-trips and validates order and active id', () => {
  const workspace = seed()
  const normalized = documents.normalizeWorkspace(workspace)
  assert.deepEqual(normalized, workspace)

  const weird = documents.normalizeWorkspace({
    schemaVersion: 1,
    workspaceId: 'ws-weird',
    documents: { a: { id: 'a', entityId: 'a', title: 'A', markdown: '' } },
    documentOrder: ['missing', 'a'],
    activeDocumentId: 'missing',
  }, { now: NOW })
  assert.deepEqual(weird.documentOrder, ['a'])
  assert.equal(weird.activeDocumentId, 'a')
  assert.equal(weird.documents.a.createdAt, NOW)
})

test('extractReferences finds unique document and class links and ignores code', () => {
  const markdown = [
    'See [A](dsh-doc://a) and [B](dsh-class://b).',
    '[A again](dsh-doc://a) and [Encoded](dsh-doc://a%2Fb).',
    '`[Fake](dsh-doc://fake)`',
    '```',
    '[Fake2](dsh-doc://fake2)',
    '```',
  ].join('\n')
  const refs = documents.extractReferences(markdown)
  assert.deepEqual(refs.map((ref) => [ref.kind, ref.id]), [
    ['document', 'a'],
    ['class', 'b'],
    ['document', 'a/b'],
  ])
  assert.deepEqual(documents.parseReferenceHref('dsh-doc://a%2Fb'), { kind: 'document', id: 'a/b' })
  assert.deepEqual(documents.parseReferenceHref('https://example.org'), null)
  assert.equal(documents.referenceHref('class', 'person'), 'dsh-class://person')
})

test('document links create relationships; class links do not', () => {
  const workspace = seed()
  const relationships = documents.buildRelationships(workspace)
  assert.equal(relationships.edges.length, 29)
  assert.deepEqual(relationships.outgoing['knowledge-graph'].sort(), ['entity', 'ontology', 'rdf', 'relationship'])
  assert.deepEqual(relationships.incoming['knowledge-graph'].sort(), [
    'entity', 'kgd', 'ontology', 'rdf', 'relationship',
  ])
  assert.deepEqual(relationships.unresolved, [])
  assert.deepEqual(relationships.selfReferences, [])

  const ontologyRelationships = relationships.edges.filter((edge) => edge.from === 'ontology')
  assert.deepEqual(ontologyRelationships.map((edge) => edge.to).sort(), [
    'entity', 'knowledge-graph', 'relationship',
  ])
  // The ontology document contains dsh-class:// links, but no class becomes an
  // edge or an unresolved document reference.
  assert.ok(!ontologyRelationships.some((edge) => edge.to === 'person'))
})

test('unresolved and self references are reported without creating edges', () => {
  let workspace = seed()
  workspace = documents.setDocumentMarkdown(
    workspace,
    'rdf',
    '[Missing](dsh-doc://missing) and [Knowledge graph](dsh-doc://knowledge-graph)',
    NOW,
  )
  let relationships = documents.buildRelationships(workspace)
  assert.deepEqual(relationships.unresolved, [{ from: 'rdf', to: 'missing' }])
  assert.ok(relationships.edges.some((edge) => edge.from === 'rdf' && edge.to === 'knowledge-graph'))

  workspace = documents.setDocumentMarkdown(
    workspace,
    'rdf',
    '[Self](dsh-doc://rdf)',
    NOW,
  )
  relationships = documents.buildRelationships(workspace)
  assert.deepEqual(relationships.selfReferences, [{ from: 'rdf', to: 'rdf' }])
  assert.ok(!relationships.edges.some((edge) => edge.to === 'rdf' && edge.from === 'rdf'))
})

test('ensuring an entity document creates it without changing the active document', () => {
  const workspace = seed()
  const ada = db.getEntity('ada-lovelace')
  const result = documents.ensureDocument(workspace, ada, NOW)
  assert.equal(result.created, true)
  assert.equal(result.doc.id, 'ada-lovelace')
  assert.equal(result.doc.title, 'Ada Lovelace')
  assert.ok(result.doc.markdown.startsWith('# Ada Lovelace'))
  assert.equal(result.workspace.activeDocumentId, 'knowledge-graph')
  assert.ok(result.workspace.documentOrder.includes('ada-lovelace'))

  const again = documents.ensureDocument(result.workspace, ada, NOW)
  assert.equal(again.created, false)
  assert.equal(again.workspace, result.workspace)
})

test('opening an entity document creates and activates it', () => {
  const workspace = seed()
  const result = documents.openOrCreateDocument(workspace, db.getEntity('ada-lovelace'), NOW)
  assert.equal(result.created, true)
  assert.equal(result.workspace.activeDocumentId, 'ada-lovelace')
})

test('rename, markdown updates, and deletion keep the workspace consistent', () => {
  const workspace = seed()
  const renamed = documents.renameDocument(workspace, 'rdf', '  RDF notes  ', NOW)
  assert.equal(renamed.documents.rdf.title, 'RDF notes')
  assert.equal(documents.renameDocument(renamed, 'rdf', '   ', NOW), renamed)
  assert.equal(documents.renameDocument(renamed, 'rdf', 'RDF notes', NOW), renamed)

  const updated = documents.setDocumentMarkdown(renamed, 'rdf', '# RDF', NOW)
  assert.equal(updated.documents.rdf.markdown, '# RDF')
  assert.equal(documents.setDocumentMarkdown(updated, 'rdf', '# RDF', NOW), updated)

  const deleted = documents.deleteDocument(updated, 'knowledge-graph')
  assert.equal(deleted.documents['knowledge-graph'], undefined)
  assert.equal(deleted.activeDocumentId, 'ontology')
  assert.ok(!deleted.documentOrder.includes('knowledge-graph'))
})

test('reorderDocument moves a document before or after another', () => {
  const workspace = seed()
  const [first, second, third] = workspace.documentOrder
  const movedAfter = documents.reorderDocument(workspace, first, third, true)
  assert.deepEqual(movedAfter.documentOrder, [
    second, third, first, ...workspace.documentOrder.slice(3),
  ])
  const movedBefore = documents.reorderDocument(workspace, third, first, false)
  assert.deepEqual(movedBefore.documentOrder, [
    third, first, second, ...workspace.documentOrder.slice(3),
  ])
  assert.equal(documents.reorderDocument(workspace, first, first, false), workspace)
  assert.equal(documents.reorderDocument(workspace, 'missing', first, false), workspace)
})

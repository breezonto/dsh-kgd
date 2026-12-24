import test from 'node:test'
import assert from 'node:assert/strict'
import { entitiesForDocuments, loadDefaultDocuments } from './default-documents.mjs'

const { documents, graph, docs, workspace: defaultWorkspace } = loadDefaultDocuments()
const NOW = '2026-01-01T00:00:00.000Z'
const extraEntity = {
  id: 'extra-entity',
  iri: 'https://example.org/ontology#extraEntity',
  label: 'Extra entity',
  aliases: [],
  classIds: [],
  description: 'An entity that has no document yet.',
}
const dbWithExtra = graph.createMockGraphDatabase({
  entities: [...entitiesForDocuments(docs), extraEntity],
})

function seed() {
  return { ...defaultWorkspace, workspaceId: 'ws-test' }
}

test('loads documents from the default working directory', () => {
  const workspace = seed()
  assert.equal(workspace.schemaVersion, 1)
  assert.equal(workspace.workspaceId, 'ws-test')
  assert.equal(workspace.documentOrder.length, docs.length)
  assert.equal(workspace.documentOrder.length, 14)
  assert.equal(workspace.activeDocumentId, docs[0].id)
  const doc = workspace.documents['knowledge-graph']
  assert.equal(doc.entityId, 'knowledge-graph')
  assert.equal(doc.title, 'Knowledge graph')
  assert.match(doc.createdAt, /^\d{4}-\d{2}-\d{2}T/)
  assert.equal(doc.createdAt, doc.updatedAt)
  assert.ok(doc.markdown.startsWith('# Knowledge graph'))
  assert.match(doc.meta.cardId, /^CD\d+$/)
  assert.equal(doc.meta.iri, 'https://example.org/ontology#knowledgeGraph')
  assert.deepEqual(doc.meta.classIds, ['concept'])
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

test('document cards expose metadata, relationships, and markdown custom data', () => {
  const workspace = seed()
  const card = documents.documentCard(workspace.documents['knowledge-graph'], workspace)
  assert.match(card.id, /^CD\d+$/)
  assert.equal(card.metadata.cardType, 'ontology-document')
  assert.equal(card.metadata.label, 'Knowledge graph')
  assert.equal(card.metadata.entityId, 'knowledge-graph')
  assert.equal(card.data.markdown, workspace.documents['knowledge-graph'].markdown)
  const reference = card.relationships.find((relationship) => (
    relationship.predicate === 'dsh:references' && relationship.target.kind === 'card'
  ))
  assert.ok(reference !== undefined)
  assert.match(reference.target.id, /^CD\d+$/)
})

test('extractReferences understands card and entity protocols', () => {
  const refs = documents.extractReferences([
    '[Card](dsh-card://CD00000001)',
    '[Entity](dsh-entity://https%3A%2F%2Fexample.org%2Fentity%2Ffoo)',
  ].join('\n'))
  assert.deepEqual(refs.map((ref) => [ref.kind, ref.id]), [
    ['card', 'CD00000001'],
    ['entity', 'https://example.org/entity/foo'],
  ])
  assert.equal(documents.referenceHref('card', 'CD00000001'), 'dsh-card://CD00000001')
  assert.equal(documents.referenceHref('entity', 'x'), 'dsh-entity://x')
  assert.deepEqual(documents.parseReferenceHref('dsh-card://CD00000001'), { kind: 'card', id: 'CD00000001' })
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
  const workspace = { ...seed(), activeDocumentId: 'knowledge-graph' }
  const extra = dbWithExtra.getEntity('extra-entity')
  const result = documents.ensureDocument(workspace, extra, NOW)
  assert.equal(result.created, true)
  assert.equal(result.doc.id, 'extra-entity')
  assert.equal(result.doc.title, 'Extra entity')
  assert.ok(result.doc.markdown.startsWith('# Extra entity'))
  assert.equal(result.workspace.activeDocumentId, 'knowledge-graph')
  assert.ok(result.workspace.documentOrder.includes('extra-entity'))

  const again = documents.ensureDocument(result.workspace, extra, NOW)
  assert.equal(again.created, false)
  assert.equal(again.workspace, result.workspace)
})

test('opening an entity document creates and activates it', () => {
  const workspace = seed()
  const result = documents.openOrCreateDocument(workspace, dbWithExtra.getEntity('extra-entity'), NOW)
  assert.equal(result.created, true)
  assert.equal(result.workspace.activeDocumentId, 'extra-entity')
})

test('rename, markdown updates, and deletion keep the workspace consistent', () => {
  const workspace = { ...seed(), activeDocumentId: 'knowledge-graph' }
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

test('closing a tab keeps its file and activating it reopens the tab', () => {
  const workspace = { ...seed(), activeDocumentId: 'knowledge-graph' }
  const closed = documents.closeDocument(workspace, 'knowledge-graph')
  assert.equal(closed.documents['knowledge-graph'].title, 'Knowledge graph')
  assert.ok(!closed.documentOrder.includes('knowledge-graph'))
  assert.equal(closed.activeDocumentId, 'ontology')
  assert.ok(documents.buildRelationships(closed).outgoing['knowledge-graph'] !== undefined)

  const reopened = documents.activateDocument(closed, 'knowledge-graph')
  assert.equal(reopened.activeDocumentId, 'knowledge-graph')
  assert.ok(reopened.documentOrder.includes('knowledge-graph'))
  assert.equal(reopened.documentOrder.at(-1), 'knowledge-graph')
  assert.equal(documents.closeDocument(closed, 'knowledge-graph'), closed)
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

test('document files round-trip frontmatter metadata and body', () => {
  const doc = docs.find((item) => item.id === 'knowledge-graph')
  const content = documents.documentFileContent(doc)
  assert.match(content, /^---\nid: "knowledge-graph"/)
  assert.match(content, /\nclasses: \["concept"\]/)
  const parsed = documents.documentFromFile('knowledge-graph.md', content, { now: NOW })
  assert.deepEqual(parsed, doc)
})

test('addDocument creates a new file id and activates it', () => {
  const workspace = seed()
  const next = documents.addDocument(workspace, {
    id: 'new-note.md',
    title: 'New note',
    markdown: 'Hello',
  }, NOW)
  assert.equal(next.documents['new-note'].title, 'New note')
  assert.equal(next.documents['new-note'].markdown, 'Hello')
  assert.equal(next.activeDocumentId, 'new-note')
  assert.ok(next.documentOrder.includes('new-note'))
  assert.equal(documents.addDocument(next, { id: 'new-note' }, NOW), next)
  assert.equal(documents.normalizeDocumentFileId('../x.md'), 'x')
})

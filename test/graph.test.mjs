import test from 'node:test'
import assert from 'node:assert/strict'
import { dbForDocuments, loadDefaultDocuments } from './default-documents.mjs'

const { graph, docs } = loadDefaultDocuments()
const db = dbForDocuments(graph, docs)

test('mock graph exposes entities, classes, and class hierarchy', () => {
  const kg = db.getEntity('knowledge-graph')
  assert.equal(kg.label, 'Knowledge graph')
  assert.deepEqual(kg.classIds, ['concept'])
  assert.ok(kg.classLabels.includes('Concept'))
  assert.ok(kg.classLabels.includes('Thing'))

  const person = db.getClass('person')
  assert.equal(person.label, 'Person')
  assert.equal(person.superClassId, 'agent')
  assert.equal(person.superClassLabel, 'Agent')

  const classes = db.entityClasses('ada-lovelace')
  assert.deepEqual(classes.map((item) => item.id), ['person', 'agent', 'thing'])
  assert.equal(db.getEntity('missing'), null)
  assert.equal(db.getClass('missing'), null)
})

test('search matches labels, aliases, ids, and class labels', () => {
  const alias = db.search('DSH')
  assert.equal(alias[0].kind, 'entity')
  assert.equal(alias[0].id, 'deepseek-harness')

  const person = db.search('person')
  assert.ok(person.some((item) => item.kind === 'class' && item.id === 'person'))
  assert.ok(person.some((item) => item.kind === 'entity' && item.id === 'ada-lovelace'))
  assert.ok(person.some((item) => item.kind === 'entity' && item.id === 'charles-babbage'))

  const first = db.search('lovelace', { limit: 1 })
  assert.equal(first.length, 1)
  assert.equal(first[0].id, 'ada-lovelace')
  assert.equal(first[0].kind, 'entity')

  const classesOnly = db.search('person', { kinds: ['class'] })
  assert.ok(classesOnly.length > 0)
  assert.ok(classesOnly.every((item) => item.kind === 'class'))

  assert.deepEqual(db.search('zzzz-no-such-thing'), [])
})

test('blank search returns entities before classes and stays within the limit', () => {
  const all = db.search('', { limit: 5 })
  assert.equal(all.length, 5)
  assert.ok(all.every((item) => item.kind === 'entity'))
  const many = db.search('', { limit: 1000 })
  const firstClassIndex = many.findIndex((item) => item.kind === 'class')
  assert.ok(firstClassIndex > 0)
  assert.ok(many.slice(firstClassIndex).every((item) => item.kind === 'class'))
})

test('custom datasets can be injected', () => {
  const custom = graph.createMockGraphDatabase({
    classes: [{ id: 'c1', iri: 'urn:c1', label: 'Widget', description: 'Test class', superClassId: null }],
    entities: [{ id: 'e1', iri: 'urn:e1', label: 'Gadget', aliases: [], classIds: ['c1'], description: 'Test entity' }],
  })
  assert.equal(custom.listEntities().length, 1)
  assert.equal(custom.listClasses().length, 1)
  assert.equal(custom.getEntity('e1').classLabels[0], 'Widget')
  assert.equal(custom.search('widget')[0].id, 'c1')
  assert.equal(custom.search('gadget')[0].id, 'e1')
})

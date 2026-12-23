import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { apply, kgdTransform } from '../index.js'
import { loadChunkRegistration, loadModule } from './harness/load-chunk.mjs'

const graph = loadModule('client.graph.js')
const documents = loadModule('client.documents.js')
const db = graph.createMockGraphDatabase()
const workspace = documents.seedWorkspace(db, graph.DOCUMENT_SEEDS, {
  now: '2026-01-01T00:00:00.000Z',
  workspaceId: 'ws-entry',
})

test('Host transform summarizes documents and document relationships', () => {
  const text = kgdTransform(workspace)
  assert.match(text, /Ontology documents workspace: 9 documents, 29 document relationships\./)
  assert.match(text, /- Knowledge graph \(entity knowledge-graph\) -> entity, relationship, ontology, rdf/)
  assert.match(text, /Document bodies:/)
  assert.match(text, /The graph is not a separate database here/)
  assert.match(kgdTransform(null), /no documents/)
})

test('Host transform recognizes both Markdown links and autolinks', () => {
  const record = {
    documents: {
      a: { entityId: 'a', title: 'A', markdown: '[B](dsh-doc://b) and <dsh-doc://c>' },
      b: { entityId: 'b', title: 'B', markdown: '' },
      c: { entityId: 'c', title: 'C', markdown: '' },
    },
    documentOrder: ['a', 'b', 'c'],
  }
  const text = kgdTransform(record)
  assert.match(text, /- A \(entity a\) -> b, c/)
})

test('Host apply registers the kgd Plaza provider', () => {
  let provider = null
  const cleanups = []
  const ctx = {
    plaza: {
      registerProvider(def) {
        provider = def
        return () => {}
      },
    },
    effect(fn) {
      cleanups.push(fn())
    },
  }
  apply(ctx)
  assert.equal(provider.id, 'kgd')
  assert.equal(provider.label, 'Ontology Documents')
  assert.equal(typeof provider.transform, 'function')
  assert.equal(cleanups.length, 1)
})

test('Client entry registers the kgd canvas/editor provider into Plaza', () => {
  const registration = loadChunkRegistration(join(new URL('../src', import.meta.url).pathname, 'client.js'))
  const fakeReact = {
    Fragment: Symbol('Fragment'),
    Component: class Component {},
    createElement: (...args) => ({ type: args[0], props: args[1] }),
    useEffect: () => {},
    useMemo: (fn) => fn(),
    useRef: (value) => ({ current: value }),
    useState: (value) => [value, () => {}],
    useCallback: (fn) => fn,
    useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
  }
  const fakeReactDom = { createPortal: (node) => node }
  const requireStub = (specifier) => {
    if (specifier === 'react') return fakeReact
    if (specifier === 'react-dom') return fakeReactDom
    throw new Error(`unexpected require(${specifier})`)
  }
  requireStub.async = async (specifier) => {
    throw new Error(`unexpected require.async(${specifier})`)
  }
  requireStub.asset = (reference) => reference
  const client = registration.factory(requireStub)
  assert.deepEqual(client.inject, ['plazaClient'])

  let provider = null
  const effects = []
  const ctx = {
    plazaClient: {
      register(def) {
        provider = def
        return () => {}
      },
    },
    effect(fn) {
      effects.push(fn())
    },
  }
  client.apply(ctx)
  assert.equal(provider.id, 'kgd')
  assert.equal(provider.label, 'Ontology Documents')
  assert.equal(typeof provider.canvas, 'function')
  assert.equal(typeof provider.editor, 'function')
  assert.equal(provider.hideConfigSave, true)
  assert.equal(effects.length, 1)
})

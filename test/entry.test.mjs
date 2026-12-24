import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { apply, kgdTransform } from '../index.js'
import { loadChunkRegistration } from './harness/load-chunk.mjs'
import { loadDefaultDocuments } from './default-documents.mjs'

const { workspace } = loadDefaultDocuments()

test('Host transform summarizes documents and document relationships', () => {
  const text = kgdTransform(workspace)
  assert.match(text, /Ontology documents workspace: 14 documents, 29 document relationships\./)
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
  let route = null
  const ctx = {
    plaza: {
      registerProvider(def) {
        provider = def
        return () => {}
      },
    },
    webServer: {
      register(nextRoute) {
        route = nextRoute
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
  assert.equal(route.kind, 'prefix')
  assert.equal(route.path, '/api/kgd')
  assert.equal(cleanups.length, 2)
})

test('Host file API lists, writes, and deletes Markdown files', async () => {
  let route = null
  const ctx = {
    plaza: { registerProvider: () => () => {} },
    webServer: {
      register(nextRoute) {
        route = nextRoute
        return () => {}
      },
    },
    effect(fn) { fn() },
  }
  apply(ctx)
  assert.ok(route !== null)

  const invoke = async (method, url, body) => {
    const request = body === undefined
      ? Readable.from([])
      : Readable.from([Buffer.from(body)])
    request.method = method
    request.url = url
    const response = {
      status: 0,
      body: '',
      writeHead(status) { this.status = status },
      end(chunk) { this.body += chunk ?? '' },
      destroy() {},
    }
    await route.handler(request, response)
    return { status: response.status, body: JSON.parse(response.body) }
  }

  const directory = await mkdtemp(join(tmpdir(), 'kgd-files-'))
  try {
    const empty = await invoke('GET', `/api/kgd/directory?path=${encodeURIComponent(directory)}`)
    assert.equal(empty.status, 200)
    assert.equal(empty.body.directory, directory)
    assert.deepEqual(empty.body.files, [])

    const created = await invoke('PUT', '/api/kgd/file', JSON.stringify({
      directory,
      name: 'hello',
      content: '---\nlabel: "Hello"\n---\n# Hello\n',
    }))
    assert.equal(created.status, 200)
    assert.equal(created.body.name, 'hello.md')

    const listed = await invoke('GET', `/api/kgd/directory?path=${encodeURIComponent(directory)}`)
    assert.deepEqual(listed.body.files.map((file) => file.name), ['hello.md'])
    assert.match(listed.body.files[0].content, /# Hello/)

    const deleted = await invoke('DELETE', `/api/kgd/file?directory=${encodeURIComponent(directory)}&name=hello.md`)
    assert.equal(deleted.status, 200)
    const after = await invoke('GET', `/api/kgd/directory?path=${encodeURIComponent(directory)}`)
    assert.deepEqual(after.body.files, [])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('Host file API uses the Plaza workspace when no directory is supplied', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'kgd-workspace-'))
  let route = null
  const ctx = {
    plaza: {
      registerProvider: () => () => {},
      async getWorkspace() { return directory },
    },
    webServer: {
      register(nextRoute) {
        route = nextRoute
        return () => {}
      },
    },
    effect(fn) { fn() },
  }
  apply(ctx)
  assert.ok(route !== null)

  const request = Readable.from([])
  request.method = 'GET'
  request.url = '/api/kgd/directory'
  const response = {
    status: 0,
    body: '',
    writeHead(status) { this.status = status },
    end(chunk) { this.body += chunk ?? '' },
    destroy() {},
  }
  try {
    await route.handler(request, response)
    assert.equal(response.status, 200)
    const body = JSON.parse(response.body)
    assert.equal(body.directory, directory)
    assert.deepEqual(body.files, [])
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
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

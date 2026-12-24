import test from 'node:test'
import assert from 'node:assert/strict'
import { loadModule } from './harness/load-chunk.mjs'

const editorChunk = loadModule('client.editor.js')

test('builds Tiptap extensions with the reference protocols allowed', () => {
  let received = null
  const StarterKit = {
    configure(options) {
      received = options
      return { kind: 'starter-kit', options }
    },
  }
  const Markdown = { kind: 'markdown' }
  const extensions = editorChunk.buildExtensions({ StarterKit, Markdown })
  assert.equal(extensions.length, 2)
  assert.equal(extensions[0].kind, 'starter-kit')
  assert.equal(extensions[1], Markdown)
  assert.deepEqual(received.link.protocols, ['dsh-doc', 'dsh-class', 'dsh-card', 'dsh-entity'])
  assert.equal(received.link.openOnClick, false)
  assert.equal(received.link.autolink, false)
  assert.equal(received.link.linkOnPaste, false)
  assert.deepEqual(received.heading.levels, [1, 2, 3])
})

test('rejects missing Tiptap classes', () => {
  assert.throws(() => editorChunk.buildExtensions({ Marigold: {} }), /StarterKit/)
  assert.throws(() => editorChunk.buildExtensions({ StarterKit: { configure() { return {} } } }), /Markdown/)
})

test('reference insertion produces a linked label plus a trailing space', () => {
  const documentLink = editorChunk.referenceInsertion({
    kind: 'document',
    id: 'ada-lovelace',
    label: 'Ada Lovelace',
  })
  assert.equal(documentLink.length, 2)
  assert.equal(documentLink[0].text, 'Ada Lovelace')
  assert.equal(documentLink[0].marks[0].type, 'link')
  assert.equal(documentLink[0].marks[0].attrs.href, 'dsh-doc://ada-lovelace')
  assert.equal(documentLink[1].text, ' ')

  const entity = editorChunk.referenceInsertion({
    kind: 'entity',
    id: 'ada-lovelace',
    label: 'Ada Lovelace',
  })
  assert.equal(entity.length, 2)
  assert.equal(entity[0].text, 'Ada Lovelace')
  assert.equal(entity[0].marks[0].type, 'link')
  assert.equal(entity[0].marks[0].attrs.href, 'dsh-entity://ada-lovelace')
  assert.equal(entity[1].text, ' ')

  const cls = editorChunk.referenceInsertion({
    kind: 'class',
    id: 'person',
    label: 'Person',
  })
  assert.equal(cls[0].marks[0].attrs.href, 'dsh-class://person')

  const encoded = editorChunk.referenceInsertion({ kind: 'document', id: 'a/b', label: 'A' })
  assert.equal(encoded[0].marks[0].attrs.href, 'dsh-doc://a%2Fb')
  assert.deepEqual(editorChunk.referenceInsertion(null), [])
  const card = editorChunk.referenceInsertion({ kind: 'card', id: 'CD00000001', label: 'A card' })
  assert.equal(card[0].marks[0].attrs.href, 'dsh-card://CD00000001')
  assert.equal(editorChunk.linkKind('dsh-doc://x'), 'document')
  assert.equal(editorChunk.linkKind('dsh-class://x'), 'class')
  assert.equal(editorChunk.linkKind('dsh-card://x'), 'card')
  assert.equal(editorChunk.linkKind('dsh-entity://x'), 'entity')
  assert.equal(editorChunk.linkKind('https://example.org'), null)
})

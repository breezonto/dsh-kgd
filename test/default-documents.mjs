import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { loadModule, pluginRoot } from './harness/load-chunk.mjs'

/**
 * Materialize the example Plaza workspace's Markdown files into the in-memory
 * document/workspace model used by the tests. The workspace is set at the
 * Plaza level; KGD no longer ships a private documents directory.
 */
export function loadDefaultDocuments() {
  const documents = loadModule('client.documents.js')
  const graph = loadModule('client.graph.js')
  const directory = process.env.PLAZA_WORKSPACE
    ?? join(pluginRoot(), '..', '..', '..', 'assets', 'plaza-example-workspace')
  const names = readdirSync(directory).filter((name) => name.endsWith('.md')).sort()
  const docs = []
  for (const name of names) {
    const doc = documents.documentFromFile(name, readFileSync(join(directory, name), 'utf8'), {
      now: '2026-01-01T00:00:00.000Z',
    })
    if (doc !== null) docs.push(doc)
  }
  const byId = {}
  for (const doc of docs) byId[doc.id] = doc
  const workspace = {
    schemaVersion: 1,
    workspaceId: 'ws-test',
    documents: byId,
    documentOrder: docs.map((doc) => doc.id),
    activeDocumentId: docs[0]?.id ?? null,
  }
  return { documents, graph, docs, workspace }
}

export function entitiesForDocuments(docs) {
  return docs.map((doc) => ({
    id: doc.id,
    label: doc.title,
    iri: doc.meta?.iri ?? '',
    aliases: doc.meta?.aliases ?? [],
    classIds: doc.meta?.classIds ?? [],
    description: doc.meta?.description ?? '',
  }))
}

export function dbForDocuments(graph, docs) {
  return graph.createMockGraphDatabase({ entities: entitiesForDocuments(docs) })
}

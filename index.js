/**
 * dsh-kgd — Host half.
 *
 * Registers the `kgd` Plaza provider so Plaza accepts this provider's tabs
 * (its Host-side `sanitizeTab` validates tab provider ids against this
 * registry), exposes an LLM-readable summary through the
 * `transform(data) -> corpora` contract, and serves the file-backed working
 * directory API (`/api/kgd`).
 *
 * The editor itself is the Client module in `src/client.js`; the ontology
 * classes are the pure chunk `src/client.graph.js`. Document entities live as
 * Markdown files in the Plaza workspace.
 */

import { mkdir, readdir, readFile, stat, unlink, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join, resolve } from 'node:path'
import { homedir } from 'node:os'

export const inject = ['plaza', 'webServer']

const PROVIDER_ID = 'kgd'
const PROVIDER_LABEL = 'Ontology Documents'
const PROVIDER_DESCRIPTION = 'Edit Markdown documents describing graph entities with Tiptap from the Plaza workspace; each document is a Card and Ctrl+Enter opens Plaza shared entity/Card search; document references create relationships.'
const MAX_BODY_CHARS = 4000
const API_PREFIX = '/api/kgd'
const FILE_NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9 ._-]*\.md$/

function json(res, status, body) {
  const text = JSON.stringify(body)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(text),
  })
  res.end(text)
}

function fail(res, status, message) {
  json(res, status, { error: message })
}

function readBody(req) {
  return new Promise((resolveBody, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > 8 * 1024 * 1024) {
        reject(new Error('request body too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolveBody(Buffer.concat(chunks).toString('utf8')))
    req.on('error', reject)
  })
}

function expandHome(value) {
  if (value === '~') return homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
  return value
}

async function resolveWorkingDirectory(input, plaza) {
  if (typeof input !== 'string' || input.trim() === '') {
    const workspace = typeof plaza?.getWorkspace === 'function' ? await plaza.getWorkspace() : null
    if (typeof workspace !== 'string' || workspace.trim() === '') {
      throw new Error('Plaza workspace is not configured')
    }
    const expandedWorkspace = expandHome(workspace.trim())
    if (!isAbsolute(expandedWorkspace)) throw new Error('Plaza workspace must be an absolute path')
    return resolve(expandedWorkspace)
  }
  const expanded = expandHome(input.trim())
  if (!isAbsolute(expanded)) throw new Error('Plaza workspace must be an absolute path')
  return resolve(expanded)
}

function documentFileName(name) {
  const raw = typeof name === 'string' ? name.trim() : ''
  if (raw === '') throw new Error('file name is required')
  const fileName = raw.toLowerCase().endsWith('.md') ? raw : `${raw}.md`
  if (basename(fileName) !== fileName || !FILE_NAME_RE.test(fileName)) {
    throw new Error('invalid file name')
  }
  return fileName
}

async function listMarkdownFiles(directory) {
  await mkdir(directory, { recursive: true })
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.toLowerCase().endsWith('.md')) continue
    const path = join(directory, entry.name)
    const [content, info] = await Promise.all([readFile(path, 'utf8'), stat(path)])
    files.push({ name: entry.name, content, mtimeMs: info.mtimeMs })
  }
  files.sort((a, b) => a.name.localeCompare(b.name))
  return files
}

async function writeMarkdownFile(directory, name, content) {
  const fileName = documentFileName(name)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, fileName), String(content ?? ''), 'utf8')
  return fileName
}

async function deleteMarkdownFile(directory, name) {
  const fileName = documentFileName(name)
  try {
    await unlink(join(directory, fileName))
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  return fileName
}

function route(plaza) {
  return {
    kind: 'prefix',
    path: API_PREFIX,
    handler: async (req, res) => {
      try {
        const url = new URL(req.url ?? '/', 'http://x')
        const rest = url.pathname.slice(API_PREFIX.length).replace(/^\/+/, '')
        const segments = rest === '' ? [] : rest.split('/')
        const method = (req.method ?? 'GET').toUpperCase()

        if (method === 'GET' && segments.length === 1 && segments[0] === 'directory') {
          const requested = url.searchParams.get('path')
          const directory = await resolveWorkingDirectory(requested ?? undefined, plaza)
          const files = await listMarkdownFiles(directory)
          json(res, 200, { directory, files })
          return
        }

        if (method === 'PUT' && segments.length === 1 && segments[0] === 'file') {
          const body = JSON.parse((await readBody(req)) || '{}')
          const directory = await resolveWorkingDirectory(body?.directory, plaza)
          const name = await writeMarkdownFile(directory, body?.name, body?.content)
          json(res, 200, { ok: true, name })
          return
        }

        if (method === 'DELETE' && segments.length === 1 && segments[0] === 'file') {
          const directory = await resolveWorkingDirectory(url.searchParams.get('directory') ?? undefined, plaza)
          const name = await deleteMarkdownFile(directory, url.searchParams.get('name') ?? '')
          json(res, 200, { ok: true, name })
          return
        }

        fail(res, 404, 'unknown route')
      } catch (error) {
        fail(res, 400, error instanceof Error ? error.message : String(error))
      }
    },
  }
}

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
  ctx.effect(() => ctx.webServer.register(route(ctx.plaza)), 'kgd: http route')
}

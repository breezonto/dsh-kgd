/**
 * dsh-kgd — browser half (entry module).
 *
 * Adds an "Ontology Documents" data view to Plaza (dsh-plaza):
 * `plazaClient.register({ id, label, canvas, editor })`.
 *
 * The domain logic lives in package-local chunks loaded with `require.async`:
 *
 *   client.graph.js      ontology classes + graph-database factory (search)
 *   client.documents.js  document model, Markdown files, Card projection, references/relationships
 *   client.editor.js     Tiptap extension config + reference insertion content
 *
 * This entry owns the React views, the per-workspace store, and the only
 * dynamic `import()` call in the bundle: Tiptap v3 from pinned esm.sh URLs.
 * Each entity is a Markdown file in the Plaza workspace; the
 * Host `/api/kgd` route reads/writes/deletes those files. Each document is a
 * Plaza Card (`CD` id in frontmatter), registers with `plaza.shared`, and uses
 * Plaza's shared palette on Ctrl+Enter. The Markdown body round-trips through
 * @tiptap/markdown; `dsh-doc://`, `dsh-card://`, `dsh-entity://`, and
 * `dsh-class://` links are the reference syntax that produces relationships.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-kgd',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    // ---------------------------------------------------------------------
    // CDN dependencies (browser-only; pinned)
    // ---------------------------------------------------------------------
    const TIPTAP_VERSION = '3.35.3'
    // esm.sh canonicalizes each semver dependency to one module URL, so
    // StarterKit, Core, and Markdown all share the same prosemirror-state
    // instance (a split instance raises "Adding different instances of a
    // keyed plugin (plugin$)").
    const TIPTAP_CORE_URL = `https://esm.sh/@tiptap/core@${TIPTAP_VERSION}`
    const TIPTAP_STARTER_KIT_URL = `https://esm.sh/@tiptap/starter-kit@${TIPTAP_VERSION}`
    const TIPTAP_MARKDOWN_URL = `https://esm.sh/@tiptap/markdown@${TIPTAP_VERSION}`

    let tiptapPromise = null
    function loadTiptap() {
      if (tiptapPromise === null) {
        tiptapPromise = withTimeout(
          Promise.all([
            import(TIPTAP_CORE_URL),
            import(TIPTAP_STARTER_KIT_URL),
            import(TIPTAP_MARKDOWN_URL),
          ]),
          20000,
          'Timed out while loading Tiptap from the CDN',
        ).then(([core, starterKit, markdown]) => ({
          Editor: core.Editor,
          StarterKit: starterKit.default ?? starterKit.StarterKit,
          Markdown: markdown.Markdown,
        })).catch((error) => {
          tiptapPromise = null
          throw error
        })
      }
      return tiptapPromise
    }

    // ---------------------------------------------------------------------
    // Package-local chunk + domain loaders (memoized)
    // ---------------------------------------------------------------------
    const chunkCache = new Map()
    function loadChunk(name) {
      if (!chunkCache.has(name)) chunkCache.set(name, require.async(`./client.${name}.js`))
      return chunkCache.get(name)
    }

    let domainPromise = null
    function loadDomain() {
      if (domainPromise === null) {
        domainPromise = Promise.all([
          loadChunk('graph'),
          loadChunk('documents'),
          loadChunk('editor'),
        ]).then(([graph, documents, editor]) => ({
          graph,
          documents,
          editor,
        })).catch((error) => {
          chunkCache.clear()
          domainPromise = null
          throw error
        })
      }
      return domainPromise
    }

    // ---------------------------------------------------------------------
    // Small helpers
    // ---------------------------------------------------------------------
    function cx(...values) {
      return values.filter(Boolean).join(' ')
    }

    function nowIso() {
      return new Date().toISOString()
    }

    const fileNameCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

    function errorText(error) {
      return error instanceof Error ? error.message : String(error)
    }

    function formatTime(value) {
      const date = new Date(value)
      return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString()
    }

    function withTimeout(promise, ms, message) {
      let timer = null
      const timeout = new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(message)), ms)
      })
      return Promise.race([promise, timeout]).finally(() => {
        if (timer !== null) clearTimeout(timer)
      })
    }

    function selectionAnchorRect(editor, selection) {
      if (typeof window !== 'undefined') {
        const domSelection = window.getSelection()
        if (domSelection !== null && domSelection.rangeCount > 0 && !domSelection.isCollapsed) {
          const rect = domSelection.getRangeAt(0).getBoundingClientRect()
          if (rect.width > 0 || rect.height > 0) {
            return { center: rect.left + rect.width / 2, top: rect.top, bottom: rect.bottom }
          }
        }
      }
      const start = editor.view.coordsAtPos(selection.from)
      const end = editor.view.coordsAtPos(selection.to)
      const left = Math.min(start.left, end.left)
      const right = Math.max(start.right, end.right)
      return {
        center: (left + right) / 2,
        top: Math.min(start.top, end.top),
        bottom: Math.max(start.bottom, end.bottom),
      }
    }

    function entityLabel(db, id) {
      return db?.getEntity(id)?.label ?? id
    }

    // ---------------------------------------------------------------------
    // Working-directory file API and workspace model
    // ---------------------------------------------------------------------
    async function kgdRequest(path, options = {}) {
      const response = await fetch(`/api/kgd${path}`, {
        method: options.method ?? 'GET',
        headers: options.body === undefined ? undefined : { 'content-type': 'application/json' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      })
      let payload = null
      try {
        payload = await response.json()
      } catch (error) {
        payload = null
      }
      if (!response.ok) {
        const message = payload !== null && typeof payload === 'object' && typeof payload.error === 'string'
          ? payload.error
          : `kgd request failed: ${response.status}`
        throw new Error(message)
      }
      return payload
    }

    function databaseForWorkspace(domain, workspace) {
      const documents = workspace?.documents ?? {}
      const entities = Object.values(documents).map((doc) => ({
        id: doc.id,
        label: doc.title,
        iri: doc.meta?.iri ?? '',
        aliases: Array.isArray(doc.meta?.aliases) ? doc.meta.aliases : [],
        classIds: Array.isArray(doc.meta?.classIds) ? doc.meta.classIds : [],
        description: doc.meta?.description ?? '',
      }))
      return domain.graph.createMockGraphDatabase({ entities })
    }

    const directoryLoads = new Map()
    const directoryWriteChains = new Map()

    function loadDirectoryRecord(domain, requestedDirectory, plaza) {
      const key = requestedDirectory ?? ''
      let promise = directoryLoads.get(key)
      if (promise === undefined) {
        const query = requestedDirectory === null ? '' : `?path=${encodeURIComponent(requestedDirectory)}`
        promise = kgdRequest(`/directory${query}`).then((result) => {
          const files = Array.isArray(result?.files) ? result.files : []
          const docs = []
          for (const file of files) {
            if (file === null || typeof file !== 'object' || typeof file.name !== 'string') continue
            const doc = domain.documents.documentFromFile(
              file.name,
              typeof file.content === 'string' ? file.content : '',
              { mtimeMs: file.mtimeMs },
            )
            if (doc !== null) docs.push(doc)
          }
          return {
            directory: typeof result?.directory === 'string' ? result.directory : requestedDirectory,
            docs,
          }
        }).finally(() => {
          directoryLoads.delete(key)
        })
        directoryLoads.set(key, promise)
      }
      return promise
    }

    function buildFileWorkspace(domain, directory, docs, record) {
      const documents = {}
      for (const doc of docs) documents[doc.id] = doc
      const order = []
      const seen = new Set()
      const sameWorkspace = typeof record?.workspaceId === 'string' && record.workspaceId === directory
      const recordOrder = sameWorkspace && Array.isArray(record?.documentOrder) ? record.documentOrder : []
      for (const id of recordOrder) {
        if (typeof id === 'string' && documents[id] !== undefined && !seen.has(id)) {
          seen.add(id)
          order.push(id)
        }
      }
      const recordActive = typeof record?.activeDocumentId === 'string'
        && order.includes(record.activeDocumentId)
        ? record.activeDocumentId
        : null
      return {
        schemaVersion: 2,
        workspaceId: directory,
        documents,
        documentOrder: order,
        activeDocumentId: recordActive ?? order[0] ?? null,
      }
    }

    async function ensureFileWorkspace(domain, requestedDirectory, record, plaza) {
      const { directory, docs } = await loadDirectoryRecord(domain, requestedDirectory, plaza)
      const existing = workspaceStores.get(directory)
      if (existing !== undefined) {
        return { store: existing, workspace: existing.getSnapshot(), directory }
      }
      const workspace = buildFileWorkspace(domain, directory, docs, record)
      const store = getWorkspaceStore(directory, workspace)
      return { store, workspace, directory }
    }

    function documentSaveSignature(doc) {
      if (doc === null || typeof doc !== 'object') return ''
      return JSON.stringify([
        doc.id ?? '',
        doc.title ?? '',
        doc.markdown ?? '',
        doc.createdAt ?? '',
        doc.updatedAt ?? '',
        doc.meta?.cardId ?? '',
        doc.meta?.iri ?? '',
        Array.isArray(doc.meta?.aliases) ? doc.meta.aliases : [],
        Array.isArray(doc.meta?.classIds) ? doc.meta.classIds : [],
        doc.meta?.description ?? '',
      ])
    }

    function enqueueDirectoryWrite(directory, task) {
      const previous = directoryWriteChains.get(directory) ?? Promise.resolve()
      const run = previous.catch(() => undefined).then(task)
      const tail = run.then(() => undefined, () => undefined)
      directoryWriteChains.set(directory, tail)
      void tail.finally(() => {
        if (directoryWriteChains.get(directory) === tail) directoryWriteChains.delete(directory)
      })
      return run
    }

    /** Write one document's Markdown file into the workspace. */
    function writeWorkspaceDocument(domain, directory, doc) {
      const name = domain.documents.documentFileName(doc)
      const content = domain.documents.documentFileContent(doc)
      return enqueueDirectoryWrite(directory, () => kgdRequest('/file', {
        method: 'PUT',
        body: { directory, name, content },
      }))
    }

    /** Delete one document's Markdown file from the workspace. */
    function deleteWorkspaceDocument(domain, directory, doc) {
      const name = domain.documents.documentFileName(doc)
      return enqueueDirectoryWrite(directory, () => kgdRequest(
        `/file?directory=${encodeURIComponent(directory)}&name=${encodeURIComponent(name)}`,
        { method: 'DELETE' },
      ))
    }

    // ---------------------------------------------------------------------
    // Per-workspace store (shared by the canvas and the right-side editor)
    // ---------------------------------------------------------------------
    const workspaceStores = new Map()

    function createWorkspaceStore(workspaceId, initialWorkspace) {
      let current = initialWorkspace
      const listeners = new Set()
      const dirtyListeners = new Set()
      const savedSignatures = new Map()
      for (const [id, doc] of Object.entries(initialWorkspace?.documents ?? {})) {
        savedSignatures.set(id, documentSaveSignature(doc))
      }
      let dirtyIds = new Set()

      function emit() {
        for (const listener of [...listeners]) listener()
      }

      function publishDirty(next) {
        if (next.size === dirtyIds.size && [...next].every((id) => dirtyIds.has(id))) return
        dirtyIds = next
        for (const listener of [...dirtyListeners]) listener()
      }

      function updateDirty(previous, next) {
        const collection = new Set(dirtyIds)
        const previousDocs = previous?.documents ?? {}
        const nextDocs = next?.documents ?? {}
        for (const [id, doc] of Object.entries(nextDocs)) {
          if (previousDocs[id] === doc) continue
          if (savedSignatures.get(id) === documentSaveSignature(doc)) collection.delete(id)
          else collection.add(id)
        }
        for (const id of Object.keys(previousDocs)) {
          if (nextDocs[id] !== undefined) continue
          collection.delete(id)
          savedSignatures.delete(id)
        }
        publishDirty(collection)
      }

      return {
        workspaceId,
        getSnapshot: () => current,
        getDirtyIds: () => dirtyIds,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        subscribeDirty(listener) {
          dirtyListeners.add(listener)
          return () => { dirtyListeners.delete(listener) }
        },
        update(updater) {
          if (current === null) return
          const next = typeof updater === 'function' ? updater(current) : updater
          if (next === null || next === undefined || next === current) return
          const previous = current
          current = next
          emit()
          updateDirty(previous, next)
        },
        markSaved(id, doc = current?.documents?.[id]) {
          if (doc === undefined || doc === null) return
          const live = current?.documents?.[id]
          if (live === undefined) return
          savedSignatures.set(id, documentSaveSignature(doc))
          const collection = new Set(dirtyIds)
          if (savedSignatures.get(id) === documentSaveSignature(live)) {
            collection.delete(id)
          } else {
            collection.add(id)
          }
          publishDirty(collection)
        },
        markDeleted(id) {
          savedSignatures.delete(id)
          const collection = new Set(dirtyIds)
          collection.delete(id)
          publishDirty(collection)
        },
      }
    }

    function getWorkspaceStore(workspaceId, initialWorkspace) {
      const existing = workspaceStores.get(workspaceId)
      if (existing !== undefined) return existing
      const store = createWorkspaceStore(workspaceId, initialWorkspace)
      workspaceStores.set(workspaceId, store)
      return store
    }

    function useWorkspaceSnapshot(store) {
      const [workspace, setWorkspace] = useState(() => (store === null ? null : store.getSnapshot()))
      useEffect(() => {
        if (store === null) {
          setWorkspace(null)
          return undefined
        }
        setWorkspace(store.getSnapshot())
        return store.subscribe(() => setWorkspace(store.getSnapshot()))
      }, [store])
      return workspace
    }

    function useWorkspaceDirtyIds(store) {
      const [dirtyIds, setDirtyIds] = useState(() => (store === null ? new Set() : store.getDirtyIds()))
      useEffect(() => {
        if (store === null) {
          setDirtyIds(new Set())
          return undefined
        }
        setDirtyIds(store.getDirtyIds())
        return store.subscribeDirty(() => setDirtyIds(store.getDirtyIds()))
      }, [store])
      return dirtyIds
    }

    function useDomain() {
      const [domain, setDomain] = useState(null)
      const [error, setError] = useState(null)
      const [tick, setTick] = useState(0)
      useEffect(() => {
        let cancelled = false
        setError(null)
        loadDomain().then((value) => {
          if (!cancelled) setDomain(value)
        }).catch((cause) => {
          if (!cancelled) setError(cause)
        })
        return () => { cancelled = true }
      }, [tick])
      return {
        domain,
        error,
        retry: () => {
          setDomain(null)
          setError(null)
          setTick((value) => value + 1)
        },
      }
    }

    /**
     * Connect to the workspace store backed by the Plaza workspace's
     * Markdown files. The canvas and the editor panel share the same store;
     * content is written to files only by explicit saves.
     */
    function useWorkspaceConnection({ workspace: plazaWorkspace, record, status, domain, plaza, onChange, persist = true }) {
      const [loaded, setLoaded] = useState(null)
      const [error, setError] = useState(null)
      const [tick, setTick] = useState(0)
      const onChangeRef = useRef(onChange)
      onChangeRef.current = onChange
      const requestedDirectory = typeof plazaWorkspace === 'string' && plazaWorkspace.trim() !== ''
        ? plazaWorkspace.trim()
        : null

      useEffect(() => {
        if (domain === null || status !== 'ready') return undefined
        let cancelled = false
        setError(null)
        setLoaded(null)
        ensureFileWorkspace(domain, requestedDirectory, record, plaza).then((result) => {
          if (cancelled) return
          setLoaded((current) => (
            current !== null && current.store === result.store && current.directory === result.directory
              ? current
              : result
          ))
          if (persist) onChangeRef.current?.(result.store.getSnapshot())
        }).catch((cause) => {
          if (cancelled) return
          setError(cause)
          setLoaded(null)
        })
        return () => { cancelled = true }
      }, [domain, status, requestedDirectory, tick, plaza])

      const workspace = useWorkspaceSnapshot(loaded?.store ?? null)
      const db = useMemo(() => (
        domain === null || workspace === null ? null : databaseForWorkspace(domain, workspace)
      ), [domain, workspace])
      return {
        store: loaded?.store ?? null,
        workspace,
        db,
        directory: loaded?.directory ?? null,
        loading: loaded === null && error === null,
        error,
        retry: () => {
          setError(null)
          setTick((value) => value + 1)
        },
      }
    }

    // ---------------------------------------------------------------------
    // Strings
    // ---------------------------------------------------------------------
    const en = {
      viewLabel: 'Ontology Documents',
      documents: 'Documents',
      openOrCreateDocument: 'Open or create a document',
      newDocument: 'New document',
      newDocumentPlaceholder: 'New document file name',
      createDocument: 'Create',
      invalidFileName: 'Enter a valid file name.',
      fileExists: 'A file with this name already exists.',
      closeTab: 'Close tab',
      close: 'Close',
      filterFiles: 'Filter files…',
      clearFilter: 'Clear filter',
      noFiles: 'No Markdown files in the Plaza workspace.',
      noMatches: 'No files match this filter.',
      fileOpenTag: 'Open',
      noDocuments: 'No open documents. Use + to open or create a document.',
      noDocumentSelected: 'No document selected. Use + to open or create a document.',
      unsavedChanges: 'Unsaved changes',
      savedNotice: (name) => `Saved ${name}`,
      saveError: 'Could not save document',
      loadingDomain: 'Loading document model…',
      loadingWorkspace: 'Preparing documents…',
      loadingEditor: 'Loading Tiptap editor…',
      loadError: 'Could not load the document model',
      workspaceError: 'Could not load the Plaza workspace',
      editorLoadError: 'Could not load the Tiptap editor',
      recordError: 'Could not load this tab’s document workspace.',
      retry: 'Retry',
      references: 'References',
      backlinks: 'Backlinks',
      relationships: 'Relationships',
      relationshipsAndProperties: 'Relationships & properties',
      cardData: 'Card data',
      cardRelationships: 'Card relationships',
      noCardRelationships: 'No card or entity relationships yet.',
      file: 'File',
      noReferences: 'No document references yet.',
      noBacklinks: 'No other document links here yet.',
      missingDocument: 'Missing document',
      referenceHint: 'A dsh-doc:// link to another document creates a relationship.',
      metadata: 'Metadata',
      title: 'Title',
      entity: 'Entity',
      iri: 'IRI',
      classes: 'Classes',
      documentId: 'Document ID',
      cardId: 'Card ID',
      updated: 'Updated',
      markdownSource: 'Markdown source',
      copy: 'Copy',
      copied: 'Copied',
      copyFailed: 'Copy failed',
      workspace: 'Workspace',
      workspaceStats: (docs, edges) => `${docs} document${docs === 1 ? '' : 's'} · ${edges} relationship${edges === 1 ? '' : 's'}`,
      graphStats: (entities, classes) => `${entities} entities · ${classes} classes`,
      graphDbLabel: 'Mock graph database',
      graphDbHint: 'Replace src/client.graph.js with a real graph store to change the source.',
      deleteDocument: 'Delete document',
      deleteConfirm: 'Delete this document?',
      deleteConfirmBody: 'Its outgoing document links stop creating relationships.',
      delete: 'Delete',
      cancel: 'Cancel',
      unresolvedCount: (n) => `${n} unresolved reference${n === 1 ? '' : 's'}`,
      selfReferences: (n) => `${n} self-reference${n === 1 ? '' : 's'}`,
      classLinksNote: 'Class labels are references only; ontology-level constraints are not enforced yet.',
      toolbar: 'Formatting toolbar',
      paragraph: 'Paragraph',
      heading1: 'Heading 1',
      heading2: 'Heading 2',
      heading3: 'Heading 3',
      bold: 'Bold',
      italic: 'Italic',
      strike: 'Strikethrough',
      underline: 'Underline',
      bulletList: 'Bulleted list',
      orderedList: 'Numbered list',
      quote: 'Blockquote',
      codeBlock: 'Code block',
      undo: 'Undo',
      redo: 'Redo',
      missingLinkNotice: (id) => `No document or graph entity found for "${id}".`,
      missingCardNotice: (id) => `Card not found: ${id}`,
      cardLinkNotice: (label) => `Card: ${label}`,
      entityLinkNotice: (label) => `Entity: ${label}`,
      noActiveDocument: 'No document selected.',
    }

    // ---------------------------------------------------------------------
    // Styles
    // ---------------------------------------------------------------------
    const styles = h('style', null, `
      .dsw-kgd { position: absolute; inset: 0; display: flex; flex-direction: column;
        min-width: 0; overflow: hidden;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font-family: var(--dsw-font, inherit); }
      .dsw-kgd-nav { flex: none; display: flex; flex-direction: row; align-items: center;
        gap: 10px; flex-wrap: wrap; min-width: 0; padding: 8px 14px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-1); }
      .dsw-kgd-doclist { flex: 1 1 220px; display: flex; align-items: center; gap: 2px;
        min-width: 0; overflow-x: auto; overflow-y: hidden; padding: 0; }
      .dsw-kgd-doc-add { appearance: none; -webkit-appearance: none; flex: none;
        width: 26px; height: 26px; display: inline-flex; align-items: center; justify-content: center;
        padding: 0; border: 1px solid transparent; border-radius: 6px; background: transparent;
        color: var(--dsw-alias-label-secondary); font-size: calc(18px * var(--dsw-plaza-font-scale, 1)); line-height: 1; cursor: pointer; }
      .dsw-kgd-doc-add:hover { color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-doc-add:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px; }
      .dsw-kgd-doc-tab { display: inline-flex; align-items: center; gap: 2px; flex: none;
        box-sizing: border-box; border: 1px solid transparent; border-radius: 6px;
        padding: 0 4px 0 2px; user-select: none; }
      .dsw-kgd-doc-tab:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-doc-tab-active { background: var(--dsw-alias-bg-layer-2);
        border-color: var(--dsw-alias-border-l1); }
      .dsw-kgd-doc-tab-dragging { opacity: 0.45; }
      .dsw-kgd-doc-tab-drop-before, .dsw-kgd-doc-tab-drop-after { position: relative; }
      .dsw-kgd-doc-tab-drop-before::before, .dsw-kgd-doc-tab-drop-after::after {
        content: ''; position: absolute; top: 2px; bottom: 2px; width: 2px; border-radius: 1px;
        background: var(--dsw-alias-brand-primary); pointer-events: none; }
      .dsw-kgd-doc-tab-drop-before::before { left: 0; }
      .dsw-kgd-doc-tab-drop-after::after { right: 0; }
      .dsw-kgd-doc-tab-label { appearance: none; -webkit-appearance: none; border: 0;
        background: transparent; color: var(--dsw-alias-label-secondary);
        font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: calc(22px * var(--dsw-plaza-font-scale, 1)); padding: 2px 4px 2px 8px; cursor: grab;
        white-space: nowrap; border-radius: 6px; max-width: 220px; overflow: hidden;
        text-overflow: ellipsis; }
      .dsw-kgd-doc-tab-label:active,
      .dsw-kgd-doc-tab-dragging .dsw-kgd-doc-tab-label { cursor: grabbing; }
      .dsw-kgd-doc-tab-label:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px; }
      .dsw-kgd-doc-tab-active .dsw-kgd-doc-tab-label { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-doc-tab-dirty { flex: none; width: 6px; height: 6px; margin: 0 2px;
        border-radius: 50%; background: var(--dsw-alias-brand-primary); }
      .dsw-kgd-doc-tab-close { appearance: none; -webkit-appearance: none; border: 0;
        background: transparent; color: var(--dsw-alias-label-secondary);
        width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center;
        border-radius: 4px; cursor: pointer; font-size: calc(15px * var(--dsw-plaza-font-scale, 1)); line-height: 1; padding: 0; flex: none; }
      .dsw-kgd-doc-tab-close:hover { background: var(--dsw-alias-bg-layer-3, rgba(0,0,0,0.08)); }
      .dsw-kgd-doc-tab-active .dsw-kgd-doc-tab-close { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-field { margin-bottom: 10px; }
      .dsw-kgd-label { display: block; margin-bottom: 4px; font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-input, .dsw-kgd-select { width: 100%; box-sizing: border-box; padding: 4px 7px;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        font-size: calc(12.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(19px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-input:focus, .dsw-kgd-select:focus { outline: 1px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px; }
      .dsw-kgd-button { appearance: none; -webkit-appearance: none; width: 100%;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(22px * var(--dsw-plaza-font-scale, 1)); padding: 3px 9px; cursor: pointer; }
      .dsw-kgd-button:hover { background: var(--dsw-alias-bg-layer-1); }
      .dsw-kgd-button:disabled { opacity: 0.5; cursor: default; }
      .dsw-kgd-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .dsw-kgd-selection-toolbar { position: fixed; z-index: 1100; box-sizing: border-box;
        max-width: calc(100vw - 16px); padding: 4px 6px; border: 0;
        border-radius: var(--dsw-radius-lg, 12px);
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-overlay));
        backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent, 0 8px 24px rgba(0, 0, 0, 0.28)); }
      .dsw-kgd-toolbar { display: flex; align-items: center; gap: 3px; flex-wrap: wrap;
        padding: 0; margin: 0; border: 0; background: transparent; }
      .dsw-kgd-tool { appearance: none; -webkit-appearance: none; border: 1px solid transparent;
        border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary);
        font-size: calc(11.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(20px * var(--dsw-plaza-font-scale, 1)); min-width: 24px; padding: 1px 6px; cursor: pointer; }
      .dsw-kgd-tool:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-tool-active { color: var(--dsw-alias-label-primary);
        border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-tool:disabled { opacity: 0.45; cursor: default; }
      .dsw-kgd-tool-sep { width: 1px; height: 16px; margin: 0 3px;
        background: var(--dsw-alias-border-l1); }
      .dsw-kgd-heading-select { width: auto; min-width: 88px; padding: 1px 4px;
        font-size: calc(11.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(20px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-editor-scroll { flex: 1; min-width: 0; min-height: 0; overflow-y: auto;
        padding: 26px clamp(18px, 5vw, 64px) 64px;
        margin-right: var(--dsw-plaza-editor-overlap, 0px);
        transition: margin-right 0.16s ease; }
      @media (prefers-reduced-motion: reduce) {
        .dsw-kgd-editor-scroll { transition: none; }
      }
      .dsw-kgd-editor-page { max-width: 820px; margin: 0 auto; }
      .dsw-kgd-content .ProseMirror { outline: none; min-height: 300px; font-size: calc(14px * var(--dsw-plaza-font-scale, 1));
        line-height: 1.7; color: var(--dsw-alias-label-primary); caret-color: var(--dsw-alias-label-primary); }
      .dsw-kgd-content .ProseMirror > :first-child { margin-top: 0; }
      .dsw-kgd-content .ProseMirror h1 { font-size: 1.65em; line-height: 1.25; font-weight: 650;
        margin: 1.1em 0 0.45em; }
      .dsw-kgd-content .ProseMirror h2 { font-size: 1.3em; line-height: 1.3; font-weight: 620;
        margin: 1.1em 0 0.4em; }
      .dsw-kgd-content .ProseMirror h3 { font-size: 1.1em; line-height: 1.35; font-weight: 620;
        margin: 1em 0 0.35em; }
      .dsw-kgd-content .ProseMirror p { margin: 0.65em 0; }
      .dsw-kgd-content .ProseMirror ul, .dsw-kgd-content .ProseMirror ol { padding-left: 1.45em;
        margin: 0.6em 0; }
      .dsw-kgd-content .ProseMirror li { margin: 0.15em 0; }
      .dsw-kgd-content .ProseMirror a { color: var(--dsw-alias-brand-primary);
        text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
      .dsw-kgd-content .ProseMirror a[href^="dsh-class://"] { text-decoration-style: dotted; }
      .dsw-kgd-content .ProseMirror blockquote { margin: 0.9em 0; padding: 0.15em 0 0.15em 1em;
        border-left: 3px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-content .ProseMirror code { padding: 1px 4px; border-radius: 4px;
        border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.9em; }
      .dsw-kgd-content .ProseMirror pre { margin: 0.8em 0; padding: 10px 12px; overflow: auto;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px;
        background: var(--dsw-alias-bg-layer-1); }
      .dsw-kgd-content .ProseMirror pre code { padding: 0; border: 0; background: transparent; }
      .dsw-kgd-content .ProseMirror hr { margin: 1.2em 0; border: 0;
        border-top: 1px solid var(--dsw-alias-border-l1); }
      .dsw-kgd-state { flex: 1; min-height: 0; display: flex; flex-direction: column; align-items: center;
        justify-content: center; gap: 10px; padding: 24px; text-align: center;
        color: var(--dsw-alias-label-secondary); font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: 1.6; }
      .dsw-kgd-state-error { color: var(--dsw-alias-state-error-primary); }
      .dsw-kgd-state-title { color: var(--dsw-alias-label-primary); font-weight: 600; }
      .dsw-kgd-explorer-backdrop { position: fixed; inset: 0; z-index: 1200;
        display: flex; align-items: center; justify-content: center; padding: 24px;
        box-sizing: border-box; background: rgba(0, 0, 0, 0.35); }
      .dsw-kgd-explorer { width: min(520px, calc(100vw - 32px));
        max-height: min(560px, calc(100vh - 48px)); display: flex; flex-direction: column;
        overflow: hidden; border: 0; border-radius: var(--dsw-radius-lg, 12px);
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
        --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
        background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-overlay));
        backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent, 0 12px 40px rgba(0, 0, 0, 0.3));
        font-family: inherit; font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: 1.5; }
      .dsw-kgd-explorer-head { flex: none; display: flex; align-items: center; gap: 4px;
        box-sizing: border-box; height: 38px; padding: 0 6px 0 16px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l3); }
      .dsw-kgd-explorer-path { display: flex; flex: 1 1 auto; justify-content: flex-end;
        min-width: 0; overflow: hidden; white-space: nowrap;
        font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(18px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-explorer-path[data-clipped] { mask-image: linear-gradient(to right, transparent, black 28px); }
      .dsw-kgd-explorer-path-text { flex: none; margin-right: auto; }
      .dsw-kgd-explorer-path-dir { color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-explorer-path-name { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-explorer-tool { appearance: none; -webkit-appearance: none; flex: none;
        display: inline-flex; align-items: center; justify-content: center; gap: 4px;
        height: 28px; padding: 0 7px; border: 0; border-radius: var(--dsw-radius-sm, 6px);
        background: transparent; color: var(--dsw-alias-label-secondary);
        font: inherit; font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: 1;
        white-space: nowrap; cursor: pointer; }
      .dsw-kgd-explorer-tool svg { flex: none; width: 14px; height: 14px; }
      .dsw-kgd-explorer-close { display: inline-flex; flex: none; align-items: center; justify-content: center;
        width: 28px; height: 28px; padding: 6px; border: 0; border-radius: var(--dsw-radius-sm, 6px);
        background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .dsw-kgd-explorer-close svg { width: 15px; height: 15px; }
      .dsw-kgd-explorer-tool:hover, .dsw-kgd-explorer-close:hover {
        color: var(--dsw-alias-label-primary); background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-explorer-tool:focus-visible, .dsw-kgd-explorer-close:focus-visible,
      .dsw-kgd-explorer-clear:focus-visible, .dsw-kgd-explorer-create:focus-visible,
      .dsw-kgd-tree-action:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
      .dsw-kgd-explorer-searchbar { flex: none; box-sizing: border-box; padding: 8px 8px 4px; }
      .dsw-kgd-explorer-searchfield { display: flex; gap: 2px; align-items: center;
        box-sizing: border-box; height: 30px; padding: 0 8px 0 6px;
        background: var(--dsw-alias-bg-layer-1);
        border: 0.5px solid var(--dsw-alias-border-l4); border-radius: var(--dsw-radius-md, 8px); }
      .dsw-kgd-explorer-searchfield:focus-within { border-color: var(--dsw-alias-state-business-primary); }
      .dsw-kgd-explorer-searchicon { flex: none; width: 14px; height: 14px;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-explorer-searchicon svg { width: 14px; height: 14px; }
      .dsw-kgd-explorer-clear { display: inline-flex; flex: none; align-items: center; justify-content: center;
        width: 24px; height: 24px; padding: 4px; border: 0; border-radius: var(--dsw-radius-sm, 6px);
        background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .dsw-kgd-explorer-clear svg { width: 14px; height: 14px; }
      .dsw-kgd-explorer-clear:hover { color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-explorer-searchinput { flex: 1 1 auto; min-width: 0; padding: 0 4px;
        color: var(--dsw-alias-label-primary); font: inherit;
        font-size: calc(12.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(19px * var(--dsw-plaza-font-scale, 1));
        background: transparent; border: none; outline: none; }
      .dsw-kgd-explorer-searchinput::placeholder { color: var(--dsw-alias-label-dimmed); }
      .dsw-kgd-explorer-searchinput::-webkit-search-cancel-button { display: none; }
      .dsw-kgd-explorer-body { flex: 1 1 auto; min-height: 0; margin-right: 2px;
        padding: 8px 0 8px 8px; overflow: auto; scrollbar-gutter: stable; }
      .dsw-kgd-tree-level { margin: 0; padding: 0; list-style: none; }
      .dsw-kgd-tree-item { margin: 0; padding: 0; }
      .dsw-kgd-tree-row { display: flex; align-items: center; width: 100%; min-width: 0;
        border-radius: var(--dsw-radius-md, 8px); }
      .dsw-kgd-tree-action { display: flex; flex: 1; gap: 6px; align-items: center;
        min-width: 0; padding: 5px 10px; color: inherit; font: inherit; text-align: left;
        background: transparent; border: 0; border-radius: var(--dsw-radius-md, 8px); cursor: pointer; }
      .dsw-kgd-explorer-fileicon { flex: none; color: var(--dsw-static-deepseek-500); }
      .dsw-kgd-tree-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
      .dsw-kgd-explorer-open { flex: none; padding-right: 10px; color: var(--dsw-alias-label-tertiary);
        font-size: calc(10px * var(--dsw-plaza-font-scale, 1)); line-height: calc(15px * var(--dsw-plaza-font-scale, 1));
        text-transform: uppercase; letter-spacing: 0.06em; }
      .dsw-kgd-explorer-match { color: var(--dsw-alias-state-business-primary); background: transparent; }
      .dsw-kgd-explorer-note { margin: 0; padding: 3px 10px; color: var(--dsw-alias-label-tertiary);
        font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(18px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-explorer-new { padding-bottom: 2px; }
      .dsw-kgd-explorer-newrow { display: flex; align-items: center; gap: 6px; min-height: 30px;
        padding: 0 4px 0 10px; border-bottom: 0.5px solid var(--dsw-alias-border-l3); }
      .dsw-kgd-explorer-newrow:focus-within { border-bottom-color: var(--dsw-alias-state-business-primary); }
      .dsw-kgd-explorer-newicon { flex: none; width: 15px; height: 15px;
        color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-explorer-newicon svg { width: 15px; height: 15px; }
      .dsw-kgd-explorer-input { flex: 1 1 auto; min-width: 0; padding: 0;
        color: var(--dsw-alias-label-primary); font: inherit;
        font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: calc(19px * var(--dsw-plaza-font-scale, 1));
        background: transparent; border: none; outline: none; }
      .dsw-kgd-explorer-input::placeholder { color: var(--dsw-alias-label-dimmed); }
      .dsw-kgd-explorer-create { appearance: none; -webkit-appearance: none; flex: none;
        padding: 2px 8px; border: 1px solid transparent; border-radius: var(--dsw-radius-sm, 6px);
        background: transparent; color: var(--dsw-alias-label-secondary); font: inherit;
        font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(20px * var(--dsw-plaza-font-scale, 1));
        cursor: pointer; }
      .dsw-kgd-explorer-create:hover:not(:disabled) { color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-explorer-create:disabled { opacity: 0.45; cursor: default; }
      .dsw-kgd-explorer-error { margin: 0; padding: 3px 10px 4px 31px; color: var(--dsw-alias-state-error-primary);
        font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(18px * var(--dsw-plaza-font-scale, 1)); }
      @media (hover: hover) {
        .dsw-kgd-tree-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
        .dsw-kgd-tree-row-current:hover { background: var(--dsw-alias-interactive-bg-active); }
      }
      .dsw-kgd-tree-row-current { background: var(--dsw-alias-interactive-bg-active); }
      .dsw-kgd-panel { padding: 2px 0 20px; font-size: calc(12.5px * var(--dsw-plaza-font-scale, 1)); line-height: 1.55;
        color: var(--dsw-alias-label-primary); }
      .dsw-kgd-panel-section { margin-bottom: 16px; }
      .dsw-kgd-panel-heading { margin-bottom: 6px; font-size: calc(10.5px * var(--dsw-plaza-font-scale, 1)); font-weight: 600;
        letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-section-toggle { appearance: none; -webkit-appearance: none; display: flex; align-items: center;
        gap: 4px; width: 100%; box-sizing: border-box; padding: 0 0 6px; border: 0; background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: calc(10.5px * var(--dsw-plaza-font-scale, 1));
        font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; text-align: left; cursor: pointer; }
      .dsw-kgd-section-toggle:hover { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-section-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: 2px; }
      .dsw-kgd-section-caret { flex: none; width: 10px; font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-section-body { display: flex; flex-direction: column; gap: 6px; }
      .dsw-kgd-info-row { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
      .dsw-kgd-info-key { flex: none; width: 68px; font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-info-value { min-width: 0; overflow-wrap: anywhere; }
      .dsw-kgd-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); overflow-wrap: anywhere; }
      .dsw-kgd-chip-row { display: flex; flex-wrap: wrap; gap: 4px; }
      .dsw-kgd-chip { padding: 0 6px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        font-size: calc(10.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(17px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-relation-list { display: flex; flex-direction: column; gap: 3px; margin-top: 4px; }
      .dsw-kgd-relation { appearance: none; -webkit-appearance: none; width: 100%; box-sizing: border-box;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        text-align: left; padding: 5px 7px; font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(17px * var(--dsw-plaza-font-scale, 1)); cursor: pointer; }
      .dsw-kgd-relation:hover { background: var(--dsw-alias-bg-layer-1); }
      .dsw-kgd-relation-meta { display: block; font-size: calc(10.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(14px * var(--dsw-plaza-font-scale, 1));
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-relation-missing { opacity: 0.65; cursor: default; }
      .dsw-kgd-note { font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); line-height: calc(16px * var(--dsw-plaza-font-scale, 1)); color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-relation-heading { display: flex; align-items: center; justify-content: space-between;
        gap: 8px; margin-top: 10px; font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-relation-heading:first-of-type { margin-top: 0; }
      .dsw-kgd-relation-count { font-weight: 400; opacity: 0.8; }
      .dsw-kgd-details { margin-top: 8px; }
      .dsw-kgd-details summary { cursor: pointer; font-size: calc(11px * var(--dsw-plaza-font-scale, 1));
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-source { width: 100%; box-sizing: border-box; min-height: 110px; max-height: 220px;
        margin-top: 6px; padding: 8px; resize: vertical; border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); line-height: calc(16px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-button-row { display: flex; gap: 6px; align-items: center; }
      .dsw-kgd-button-row .dsw-kgd-button { width: auto; }
      .dsw-kgd-danger { appearance: none; -webkit-appearance: none; border: 1px solid var(--dsw-alias-state-error-primary);
        border-radius: 6px; background: transparent; color: var(--dsw-alias-state-error-primary);
        font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(22px * var(--dsw-plaza-font-scale, 1)); padding: 3px 9px; cursor: pointer; }
      .dsw-kgd-danger:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-confirm { padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px;
        background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-confirm-actions { display: flex; gap: 6px; margin-top: 6px; }
      .dsw-kgd-inline-error { color: var(--dsw-alias-state-error-primary); }
      .dsw-kgd-toast { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%);
        z-index: 20; max-width: min(520px, calc(100% - 32px)); padding: 7px 12px; border-radius: 8px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay);
        color: var(--dsw-alias-label-primary); font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(18px * var(--dsw-plaza-font-scale, 1));
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.22); }
    `)

    // ---------------------------------------------------------------------
    // Tiptap editor + Plaza shared-search adapter
    // ---------------------------------------------------------------------
    function DocumentEditor({
      documentId,
      initialMarkdown,
      plaza,
      editorChunk,
      onContentChange,
      onOpenDocument,
      onOpenCard,
      onOpenEntity,
    }) {
      const containerRef = useRef(null)
      const editorRef = useRef(null)
      const [status, setStatus] = useState('loading')
      const [error, setError] = useState(null)
      const [retryTick, setRetryTick] = useState(0)
      const [, forceToolbar] = useState(0)
      const selectionToolbarRef = useRef(null)
      const editorFocusedRef = useRef(false)

      const onContentChangeRef = useRef(onContentChange)
      const onOpenDocumentRef = useRef(onOpenDocument)
      const onOpenCardRef = useRef(onOpenCard)
      const onOpenEntityRef = useRef(onOpenEntity)
      onContentChangeRef.current = onContentChange
      onOpenDocumentRef.current = onOpenDocument
      onOpenCardRef.current = onOpenCard
      onOpenEntityRef.current = onOpenEntity

      function adaptSearchResult(result) {
        if (result === null || result === undefined) return null
        if (result.kind === 'class') return { kind: 'class', id: result.id, label: result.label }
        if (result.kind === 'card') {
          const card = result.card
          if (card?.metadata?.cardType === 'ontology-document'
            && typeof card.metadata.entityId === 'string'
            && card.metadata.entityId !== '') {
            return { kind: 'document', id: card.metadata.entityId, label: result.label }
          }
          return { kind: 'card', id: result.id, label: result.label }
        }
        if (result.kind === 'entity') return { kind: 'entity', id: result.id, label: result.label }
        return null
      }

      function insertResult(result) {
        const editor = editorRef.current
        if (editor === null || result === null || result === undefined) return
        const adapted = adaptSearchResult(result)
        if (adapted === null) return
        const content = editorChunk.referenceInsertion(adapted)
        if (!Array.isArray(content) || content.length === 0) return
        editor.chain().focus().insertContent(content).run()
      }

      function openPalette() {
        if (plaza === null || plaza === undefined || typeof plaza.search?.open !== 'function') return
        const editor = editorRef.current
        if (editor === null) return
        let left = 160
        let top = 160
        try {
          const coords = editor.view.coordsAtPos(editor.state.selection.from)
          left = coords.left
          top = coords.bottom + 6
        } catch (cause) {
          // Keep the fallback position.
        }
        plaza.search.open({
          anchor: { left, top },
          onSelect: (result) => insertResult(result),
        })
      }
      const openPaletteRef = useRef(openPalette)
      openPaletteRef.current = openPalette

      useEffect(() => {
        let cancelled = false
        let editor = null
        let cleanupDom = null
        setStatus('loading')
        setError(null)

        loadTiptap().then(({ Editor, StarterKit, Markdown }) => {
          if (cancelled) return
          if (containerRef.current === null) {
            throw new Error('The editor container was not mounted')
          }
          const extensions = editorChunk.buildExtensions({ StarterKit, Markdown })
          editor = new Editor({
            element: containerRef.current,
            extensions,
            content: initialMarkdown,
            contentType: 'markdown',
            editorProps: {
              attributes: {
                class: 'dsw-kgd-prosemirror',
                'aria-label': 'Document Markdown editor',
                spellcheck: 'true',
              },
            },
            onUpdate: ({ editor: instance }) => {
              if (!cancelled) onContentChangeRef.current?.(instance.getMarkdown())
            },
            onFocus: () => {
              if (cancelled) return
              editorFocusedRef.current = true
              forceToolbar((value) => value + 1)
            },
            onBlur: (props) => {
              if (cancelled) return
              const next = props?.event?.relatedTarget
              if (next instanceof Node && selectionToolbarRef.current !== null
                && selectionToolbarRef.current.contains(next)) return
              editorFocusedRef.current = false
              forceToolbar((value) => value + 1)
            },
            onTransaction: () => {
              if (!cancelled) forceToolbar((value) => value + 1)
            },
          })
          editorRef.current = editor
          setStatus('ready')

          const dom = editor.view.dom
          const onKeyDown = (event) => {
            if (event.key !== 'Enter' || event.isComposing || event.repeat) return
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
            event.preventDefault()
            event.stopPropagation()
            openPaletteRef.current?.()
          }
          const onClick = (event) => {
            const target = event.target
            if (!(target instanceof Element)) return
            const anchor = target.closest('a[href]')
            if (anchor === null) return
            const href = anchor.getAttribute('href') ?? ''
            if (href.startsWith('dsh-doc://')) {
              event.preventDefault()
              event.stopPropagation()
              let id = href.slice('dsh-doc://'.length)
              try {
                id = decodeURIComponent(id)
              } catch (cause) {
                // Keep the raw id.
              }
              onOpenDocumentRef.current?.(id)
              return
            }
            if (href.startsWith('dsh-class://')) {
              event.preventDefault()
              event.stopPropagation()
              return
            }
            if (href.startsWith('dsh-card://') || href.startsWith('dsh-entity://')) {
              event.preventDefault()
              event.stopPropagation()
              const prefix = href.startsWith('dsh-card://') ? 'dsh-card://' : 'dsh-entity://'
              let id = href.slice(prefix.length)
              try {
                id = decodeURIComponent(id)
              } catch (cause) {
                // Keep the raw id.
              }
              if (prefix === 'dsh-card://') onOpenCardRef.current?.(id)
              else onOpenEntityRef.current?.(id)
            }
          }
          dom.addEventListener('keydown', onKeyDown, true)
          dom.addEventListener('click', onClick)
          cleanupDom = () => {
            dom.removeEventListener('keydown', onKeyDown, true)
            dom.removeEventListener('click', onClick)
          }
        }).catch((cause) => {
          if (cancelled) return
          setStatus('error')
          setError(cause)
          console.error('dsh-kgd: failed to create the Tiptap editor', cause)
        })

        return () => {
          cancelled = true
          if (cleanupDom !== null) cleanupDom()
          if (editor !== null) editor.destroy()
          editorRef.current = null
        }
      }, [retryTick])

      function renderToolbar() {
        const editor = editorRef.current
        const ready = status === 'ready' && editor !== null
        let headingValue = 'p'
        if (ready) {
          if (editor.isActive('heading', { level: 1 })) headingValue = '1'
          else if (editor.isActive('heading', { level: 2 })) headingValue = '2'
          else if (editor.isActive('heading', { level: 3 })) headingValue = '3'
        }
        const tool = (label, title, active, disabled, action) => h('button', {
          type: 'button',
          className: cx('dsw-kgd-tool', active && 'dsw-kgd-tool-active'),
          title,
          'aria-label': title,
          'aria-pressed': active ? 'true' : 'false',
          disabled,
          onMouseDown: (event) => event.preventDefault(),
          onClick: () => {
            if (ready) action(editor)
          },
        }, label)
        if (!ready) return null
        return h('div', { className: 'dsw-kgd-toolbar', role: 'toolbar', 'aria-label': en.toolbar },
          h('select', {
            className: 'dsw-kgd-select dsw-kgd-heading-select',
            value: headingValue,
            'aria-label': 'Text style',
            onChange: (event) => {
              const value = event.target.value
              if (value === 'p') editor.chain().focus().setParagraph().run()
              else editor.chain().focus().toggleHeading({ level: Number(value) }).run()
            },
          },
            h('option', { value: 'p' }, en.paragraph),
            h('option', { value: '1' }, en.heading1),
            h('option', { value: '2' }, en.heading2),
            h('option', { value: '3' }, en.heading3)),
          h('span', { className: 'dsw-kgd-tool-sep' }),
          tool('B', en.bold, editor.isActive('bold'), false, (ed) => ed.chain().focus().toggleBold().run()),
          tool('I', en.italic, editor.isActive('italic'), false, (ed) => ed.chain().focus().toggleItalic().run()),
          tool('U', en.underline, editor.isActive('underline'), false, (ed) => ed.chain().focus().toggleUnderline().run()),
          tool('S', en.strike, editor.isActive('strike'), false, (ed) => ed.chain().focus().toggleStrike().run()),
          h('span', { className: 'dsw-kgd-tool-sep' }),
          tool('List', en.bulletList, editor.isActive('bulletList'), false, (ed) => ed.chain().focus().toggleBulletList().run()),
          tool('1.', en.orderedList, editor.isActive('orderedList'), false, (ed) => ed.chain().focus().toggleOrderedList().run()),
          tool('Quote', en.quote, editor.isActive('blockquote'), false, (ed) => ed.chain().focus().toggleBlockquote().run()),
          tool('Code', en.codeBlock, editor.isActive('codeBlock'), false, (ed) => ed.chain().focus().toggleCodeBlock().run()),
          h('span', { className: 'dsw-kgd-tool-sep' }),
          tool('Undo', en.undo, false, !editor.can().undo(), (ed) => ed.chain().focus().undo().run()),
          tool('Redo', en.redo, false, !editor.can().redo(), (ed) => ed.chain().focus().redo().run()))
      }

      const editorBody = status === 'error'
        ? h('div', { className: 'dsw-kgd-state dsw-kgd-state-error' },
            h('div', { className: 'dsw-kgd-state-title' }, en.editorLoadError),
            h('div', null, errorText(error)),
            h('button', {
              type: 'button',
              className: 'dsw-kgd-button',
              onClick: () => setRetryTick((value) => value + 1),
            }, en.retry))
        : h('div', { className: 'dsw-kgd-editor-scroll' },
            status === 'loading'
              ? h('div', { className: 'dsw-kgd-note', style: { padding: '0 0 12px' } }, en.loadingEditor)
              : null,
            h('div', {
              className: 'dsw-kgd-editor-page',
              'data-document-id': documentId,
            },
              h('div', { className: 'dsw-kgd-content', ref: containerRef })))

      let selectionToolbar = null
      const editor = editorRef.current
      if (status === 'ready' && editor !== null && editorFocusedRef.current) {
        const selection = editor.state.selection
        if (selection !== null && !selection.empty) {
          try {
            const anchor = selectionAnchorRect(editor, selection)
            const viewportWidth = typeof window === 'undefined' ? 0 : window.innerWidth
            const half = viewportWidth > 0 ? Math.min(220, Math.max(0, viewportWidth / 2 - 8)) : 220
            const left = viewportWidth > 0
              ? Math.min(Math.max(anchor.center, half + 8), Math.max(half + 8, viewportWidth - half - 8))
              : anchor.center
            const placeBelow = anchor.top < 64
            selectionToolbar = h('div', {
              ref: selectionToolbarRef,
              className: 'dsw-kgd-selection-toolbar',
              style: {
                left: `${left}px`,
                top: `${placeBelow ? anchor.bottom + 8 : anchor.top - 8}px`,
                transform: placeBelow ? 'translateX(-50%)' : 'translate(-50%, -100%)',
              },
              onBlur: (event) => {
                const next = event.relatedTarget
                if (next instanceof Node && event.currentTarget.contains(next)) return
                if (next instanceof Node && editorRef.current?.view?.dom?.contains(next)) return
                editorFocusedRef.current = false
                forceToolbar((value) => value + 1)
              },
            }, renderToolbar())
          } catch (error) {
            selectionToolbar = null
          }
        }
      }

      return h(React.Fragment, null,
        editorBody,
        selectionToolbar)
    }

    function iconSymbol(id) {
      return h('svg', { width: 16, height: 16, 'aria-hidden': 'true', 'data-icon': id },
        h('use', { href: `#${id}` }))
    }

    function explorerPathParts(value) {
      const path = typeof value === 'string' ? value : ''
      const trimmed = path.replace(/[/\\]+$/, '')
      if (trimmed === '') return { directory: '', name: path }
      const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\')) + 1
      return { directory: trimmed.slice(0, cut), name: trimmed.slice(cut) }
    }

    function MarkdownFileIcon() {
      return h('svg', {
        width: 16,
        height: 16,
        viewBox: '0 0 28 28',
        fill: 'none',
        className: 'dsw-kgd-explorer-fileicon',
        'aria-hidden': 'true',
      },
        h('path', {
          d: 'M8.48924 28H19.5108C21.6479 28 22.7165 28 23.5594 27.6509C24.6833 27.1853 25.5762 26.2924 26.0417 25.1685C26.3909 24.3256 26.3909 23.257 26.3909 21.1199V8.79443C26.3909 8.32877 26.3909 8.09593 26.3471 7.87507C26.2887 7.58058 26.173 7.30042 26.0067 7.05048C25.882 6.86303 25.7177 6.69799 25.3893 6.36792L20.0611 1.01354C19.7304 0.681235 19.5651 0.515081 19.3769 0.38885C19.126 0.220541 18.8443 0.103463 18.5481 0.0443412C18.3259 0 18.0915 0 17.6226 0H8.48924C6.35209 0 5.28351 0 4.4406 0.349145C3.31672 0.814671 2.4238 1.70759 1.95828 2.83147C1.60913 3.67438 1.60913 4.74296 1.60913 6.88011V21.1199C1.60913 23.257 1.60913 24.3256 1.95828 25.1685C2.4238 26.2924 3.31672 27.1853 4.4406 27.6509C5.28351 28 6.35209 28 8.48924 28Z',
          fill: 'currentColor',
        }),
        h('path', {
          d: 'M26.3909 7.37445L19.0525 0V3.77445C19.0525 4.89271 19.0525 5.45184 19.2352 5.89289C19.4788 6.48096 19.946 6.94818 20.5341 7.19176C20.9751 7.37445 21.5342 7.37445 22.6525 7.37445H26.3909Z',
          fill: 'var(--dsw-static-neutral-00)',
          fillOpacity: 0.7,
        }),
        h('g', {
          color: 'var(--dsw-static-neutral-00)',
          transform: 'translate(14 16) scale(1.22) translate(-14 -16)',
        }, h('path', {
          d: 'M8.7588 19.5V14.6H9.8998L11.9298 17.932H11.3278L13.3018 14.6H14.4428L14.4568 19.5H13.1828L13.1688 16.539H13.3858L11.9088 19.017H11.2928L9.7738 16.539H10.0398V19.5H8.7588ZM15.4375 19.5V14.6H17.7545C18.2958 14.6 18.7718 14.7003 19.1825 14.901C19.5932 15.1017 19.9128 15.384 20.1415 15.748C20.3748 16.112 20.4915 16.546 20.4915 17.05C20.4915 17.5493 20.3748 17.9833 20.1415 18.352C19.9128 18.716 19.5932 18.9983 19.1825 19.199C18.7718 19.3997 18.2958 19.5 17.7545 19.5H15.4375ZM16.8235 18.394H17.6985C17.9785 18.394 18.2212 18.3427 18.4265 18.24C18.6365 18.1327 18.7998 17.9787 18.9165 17.778C19.0332 17.5727 19.0915 17.33 19.0915 17.05C19.0915 16.7653 19.0332 16.5227 18.9165 16.322C18.7998 16.1213 18.6365 15.9697 18.4265 15.867C18.2212 15.7597 17.9785 15.706 17.6985 15.706H16.8235V18.394Z',
          fill: 'currentColor',
        })))
    }

    function highlightFileName(name, query) {
      const needle = query.trim().toLowerCase()
      if (needle === '') return name
      const lower = name.toLowerCase()
      const parts = []
      let at = 0
      let index = lower.indexOf(needle, at)
      while (index >= 0) {
        if (index > at) parts.push(name.slice(at, index))
        parts.push(h('mark', {
          key: index,
          className: 'dsw-kgd-explorer-match',
        }, name.slice(index, index + needle.length)))
        at = index + needle.length
        index = lower.indexOf(needle, at)
      }
      if (at < name.length) parts.push(name.slice(at))
      return parts.length === 0 ? name : parts
    }

    function DocumentExplorer({ directory, files, openIds, activeId, onOpen, onCreate, onClose }) {
      const [query, setQuery] = useState('')
      const [creating, setCreating] = useState(false)
      const [draft, setDraft] = useState('')
      const [error, setError] = useState(null)
      const searchRef = useRef(null)
      const draftRef = useRef(null)
      const currentRef = useRef(null)
      const pathRef = useRef(null)
      const pathTextRef = useRef(null)

      useEffect(() => {
        if (creating) draftRef.current?.focus()
        else searchRef.current?.focus()
      }, [creating])
      useEffect(() => {
        if (typeof currentRef.current?.scrollIntoView === 'function') {
          currentRef.current.scrollIntoView({ block: 'nearest' })
        }
      }, [])
      useEffect(() => {
        const outer = pathRef.current
        const inner = pathTextRef.current
        if (outer === null || inner === null) return undefined
        const apply = () => outer.toggleAttribute('data-clipped', inner.offsetWidth > outer.clientWidth)
        apply()
        if (typeof ResizeObserver === 'undefined') return undefined
        const observer = new ResizeObserver(apply)
        observer.observe(outer)
        observer.observe(inner)
        return () => observer.disconnect()
      }, [directory])
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          if (creating) {
            setCreating(false)
            setDraft('')
            setError(null)
            return
          }
          onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [creating, onClose])

      const toggleCreate = () => {
        if (creating) {
          setCreating(false)
          setDraft('')
          setError(null)
          return
        }
        setCreating(true)
        setError(null)
      }
      const submitCreate = () => {
        const message = onCreate(draft)
        if (typeof message === 'string' && message !== '') {
          setError(message)
          return
        }
        setError(null)
      }
      const normalized = query.trim().toLowerCase()
      const visible = normalized === ''
        ? files
        : files.filter((file) => file.name.toLowerCase().includes(normalized))
      const pathParts = explorerPathParts(directory)
      const noFilesMessage = normalized === '' || files.length === 0 ? en.noFiles : en.noMatches

      return h('div', {
        className: 'dsw-kgd-explorer-backdrop',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onClose()
        },
      },
        h('div', {
          className: 'dsw-kgd-explorer',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': en.openOrCreateDocument,
        },
          h('div', { className: 'dsw-kgd-explorer-head' },
            h('span', {
              ref: pathRef,
              className: 'dsw-kgd-explorer-path',
              title: directory,
            },
              h('span', { ref: pathTextRef, className: 'dsw-kgd-explorer-path-text' },
                pathParts.directory !== ''
                  ? h('span', { className: 'dsw-kgd-explorer-path-dir' }, pathParts.directory)
                  : null,
                h('span', { className: 'dsw-kgd-explorer-path-name' }, pathParts.name))),
            h('button', {
              type: 'button',
              className: 'dsw-kgd-explorer-tool',
              title: en.newDocument,
              'aria-label': en.newDocument,
              'aria-expanded': creating ? 'true' : 'false',
              onClick: toggleCreate,
            },
              iconSymbol('dsw-icon-plus-outline-regular'),
              h('span', null, en.newDocument)),
            h('button', {
              type: 'button',
              className: 'dsw-kgd-explorer-close',
              title: en.close,
              'aria-label': en.close,
              onClick: onClose,
            }, iconSymbol('dsw-icon-close-outline-regular'))),
          h('div', { className: 'dsw-kgd-explorer-searchbar' },
            h('div', { className: 'dsw-kgd-explorer-searchfield' },
              h('span', { className: 'dsw-kgd-explorer-searchicon' },
                iconSymbol('dsw-icon-search-outline-regular')),
              h('input', {
                ref: searchRef,
                type: 'search',
                className: 'dsw-kgd-explorer-searchinput',
                placeholder: en.filterFiles,
                'aria-label': en.filterFiles,
                value: query,
                spellCheck: false,
                onChange: (event) => setQuery(event.target.value),
              }),
              query !== ''
                ? h('button', {
                    type: 'button',
                    className: 'dsw-kgd-explorer-clear',
                    title: en.clearFilter,
                    'aria-label': en.clearFilter,
                    onClick: () => {
                      setQuery('')
                      searchRef.current?.focus()
                    },
                  }, iconSymbol('dsw-icon-close-outline-regular'))
                : null)),
          h('div', { className: 'dsw-kgd-explorer-body' },
            creating
              ? h('div', { className: 'dsw-kgd-explorer-new' },
                  h('form', {
                    className: 'dsw-kgd-explorer-newrow',
                    onSubmit: (event) => {
                      event.preventDefault()
                      submitCreate()
                    },
                  },
                    h('span', { className: 'dsw-kgd-explorer-newicon' },
                      iconSymbol('dsw-icon-plus-outline-regular')),
                    h('input', {
                      ref: draftRef,
                      type: 'text',
                      className: 'dsw-kgd-explorer-input',
                      placeholder: en.newDocumentPlaceholder,
                      'aria-label': en.newDocumentPlaceholder,
                      value: draft,
                      spellCheck: false,
                      onChange: (event) => {
                        setDraft(event.target.value)
                        if (error !== null) setError(null)
                      },
                    }),
                    h('button', {
                      type: 'submit',
                      className: 'dsw-kgd-explorer-create',
                      disabled: draft.trim() === '',
                    }, en.createDocument)),
                  error !== null
                    ? h('div', { className: 'dsw-kgd-explorer-error', role: 'alert' }, error)
                    : null)
              : null,
            visible.length === 0
              ? h('div', { className: 'dsw-kgd-explorer-note' }, noFilesMessage)
              : h('ul', { className: 'dsw-kgd-tree-level' },
                  visible.map((file) => {
                    const current = file.id === activeId
                    const open = openIds.has(file.id)
                    return h('li', { key: file.id, className: 'dsw-kgd-tree-item' },
                      h('div', {
                        className: cx('dsw-kgd-tree-row', current && 'dsw-kgd-tree-row-current'),
                      },
                        h('button', {
                          ref: current ? currentRef : undefined,
                          type: 'button',
                          className: 'dsw-kgd-tree-action',
                          title: file.name,
                          'aria-current': current ? 'true' : undefined,
                          onClick: () => onOpen(file.id),
                        },
                          MarkdownFileIcon(),
                          h('span', { className: 'dsw-kgd-tree-name' },
                            highlightFileName(file.name, query))),
                        open
                          ? h('span', { className: 'dsw-kgd-explorer-open' }, en.fileOpenTag)
                          : null))
                  })))))
    }

    // ---------------------------------------------------------------------
    // Canvas
    // ---------------------------------------------------------------------
    function DocumentCanvas({ record, status, onChange, registerPanelInset, plaza, tabId, workspace: plazaWorkspace }) {
      const { domain, error, retry } = useDomain()
      const { store, workspace, db, directory, loading: workspaceLoading, error: workspaceError, retry: retryWorkspace } = useWorkspaceConnection({
        workspace: plazaWorkspace,
        record,
        status,
        domain,
        plaza,
        onChange,
      })
      const dirtyIds = useWorkspaceDirtyIds(store)
      const [notice, setNotice] = useState(null)
      const [dragDocId, setDragDocId] = useState(null)
      const [dropHint, setDropHint] = useState(null)
      const [explorerOpen, setExplorerOpen] = useState(false)
      const saveDocumentRef = useRef(null)

      const saveDocument = async (documentId = null) => {
        if (domain === null || store === null || directory === null) return false
        const snapshot = store.getSnapshot()
        if (snapshot === null) return false
        const id = typeof documentId === 'string' && documentId !== ''
          ? documentId
          : snapshot.activeDocumentId
        const doc = id === null ? null : (snapshot.documents?.[id] ?? null)
        if (doc === null) return false
        try {
          await writeWorkspaceDocument(domain, directory, doc)
          store.markSaved(id, doc)
          onChange?.(store.getSnapshot())
          setNotice(en.savedNotice(domain.documents.documentFileName(doc)))
          return true
        } catch (error) {
          setNotice(`${en.saveError}: ${errorText(error)}`)
          return false
        }
      }
      saveDocumentRef.current = saveDocument

      // Ctrl+S (Cmd+S on macOS) saves the active document file. There is no
      // background autosave: edits stay in the workspace store until this runs.
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.defaultPrevented || event.repeat || event.isComposing) return
          if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return
          if (event.key.toLowerCase() !== 's') return
          event.preventDefault()
          event.stopPropagation()
          const active = document.activeElement
          if (active instanceof HTMLElement && active.closest('.dsw-kgd-panel') !== null
            && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA')) {
            active.blur()
          }
          void saveDocumentRef.current?.()
        }
        window.addEventListener('keydown', onKeyDown, true)
        return () => window.removeEventListener('keydown', onKeyDown, true)
      }, [])

      const navObserverRef = useRef(null)
      const navRef = React.useCallback((node) => {
        if (navObserverRef.current !== null) {
          navObserverRef.current.disconnect()
          navObserverRef.current = null
        }
        if (typeof registerPanelInset !== 'function') return
        if (node === null) {
          registerPanelInset(0)
          return
        }
        const report = () => registerPanelInset(Math.ceil(node.getBoundingClientRect().height))
        report()
        if (typeof ResizeObserver !== 'undefined') {
          navObserverRef.current = new ResizeObserver(report)
          navObserverRef.current.observe(node)
        }
      }, [registerPanelInset])

      useEffect(() => () => {
        if (typeof registerPanelInset === 'function') registerPanelInset(0)
      }, [registerPanelInset])

      useEffect(() => {
        if (store === null || workspace === null || domain === null || directory === null) return
        if (typeof plaza?.cards?.createId !== 'function') return
        const missingIds = Object.values(workspace.documents ?? {})
          .filter((doc) => typeof doc?.meta?.cardId !== 'string' || doc.meta.cardId === '')
          .map((doc) => doc.id)
        if (missingIds.length === 0) return
        const dirtyBefore = store.getDirtyIds()
        store.update((current) => {
          let next = current
          for (const doc of Object.values(current.documents ?? {})) {
            if (typeof doc?.meta?.cardId === 'string' && doc.meta.cardId !== '') continue
            next = {
              ...next,
              documents: {
                ...next.documents,
                [doc.id]: {
                  ...doc,
                  meta: { ...(doc.meta ?? {}), cardId: plaza.cards.createId() },
                },
              },
            }
          }
          return next
        })
        const next = store.getSnapshot()
        const migrated = missingIds
          .map((id) => next?.documents?.[id])
          .filter((doc) => doc !== undefined && doc !== null && !dirtyBefore.has(doc.id))
        if (migrated.length === 0) return
        void (async () => {
          for (const doc of migrated) {
            try {
              await writeWorkspaceDocument(domain, directory, doc)
              store.markSaved(doc.id, doc)
            } catch (error) {
              setNotice(`${en.saveError}: ${errorText(error)}`)
              return
            }
          }
          onChange?.(store.getSnapshot())
        })()
      }, [store, workspace, plaza, domain, directory, onChange])

      useEffect(() => {
        if (plaza === null || plaza === undefined || typeof plaza.shared?.register !== 'function') return undefined
        if (domain === null || workspace === null) return undefined
        const timer = setTimeout(() => {
          const source = `kgd:${typeof tabId === 'string' && tabId !== '' ? tabId : 'default'}`
          const cards = domain.documents.listDocumentCards(workspace)
          const classes = typeof db?.listClasses === 'function' ? db.listClasses() : []
          const entities = classes.map((entity) => ({
            id: entity.id,
            kind: 'class',
            label: entity.label ?? entity.id,
            iri: entity.iri ?? '',
            description: entity.description ?? '',
            aliases: Array.isArray(entity.aliases) ? entity.aliases : [],
          }))
          plaza.shared.register(source, {
            providerId: 'kgd',
            tabId: typeof tabId === 'string' ? tabId : null,
            cards,
            entities,
          })
        }, 250)
        return () => clearTimeout(timer)
      }, [plaza, tabId, domain, workspace, db])

      useEffect(() => {
        if (notice === null) return undefined
        const timer = setTimeout(() => setNotice(null), 4000)
        return () => clearTimeout(timer)
      }, [notice])

      if (error !== null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state dsw-kgd-state-error' },
            h('div', { className: 'dsw-kgd-state-title' }, en.loadError),
            h('div', null, errorText(error)),
            h('button', { type: 'button', className: 'dsw-kgd-button', onClick: retry }, en.retry)))
      }
      if (domain === null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state' }, en.loadingDomain))
      }
      if (workspaceError !== null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state dsw-kgd-state-error' },
            h('div', { className: 'dsw-kgd-state-title' }, en.workspaceError),
            h('div', null, errorText(workspaceError)),
            h('button', { type: 'button', className: 'dsw-kgd-button', onClick: retryWorkspace }, en.retry)))
      }
      if (status === 'error' && store === null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state dsw-kgd-state-error' }, en.recordError))
      }
      if (workspaceLoading || store === null || workspace === null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state' }, en.loadingWorkspace))
      }

      const docs = domain.documents.listDocuments(workspace)
      const allFiles = Object.values(workspace.documents ?? {})
        .map((doc) => ({ id: doc.id, name: domain.documents.documentFileName(doc) }))
        .sort((left, right) => fileNameCollator.compare(left.name, right.name))
      const activeDoc = workspace.activeDocumentId === null
        ? null
        : (workspace.documents[workspace.activeDocumentId] ?? null)

      const selectDocument = (id) => {
        store.update((current) => domain.documents.activateDocument(current, id))
        onChange?.(store.getSnapshot())
      }
      const closeDocumentById = (id) => {
        store.update((current) => domain.documents.closeDocument(current, id))
        onChange?.(store.getSnapshot())
        setDragDocId(null)
        setDropHint(null)
      }
      const reorderDocument = (sourceId, targetId, after) => {
        store.update((current) => domain.documents.reorderDocument(current, sourceId, targetId, after))
        onChange?.(store.getSnapshot())
      }
      const startDocDrag = (event, docId) => {
        if (event.dataTransfer !== null && event.dataTransfer !== undefined) {
          event.dataTransfer.effectAllowed = 'move'
          event.dataTransfer.setData('text/plain', docId)
        }
        setDragDocId(docId)
        setDropHint(null)
      }
      const endDocDrag = () => {
        setDragDocId(null)
        setDropHint(null)
      }
      const dragOverDoc = (event, docId) => {
        if (dragDocId === null || dragDocId === docId) return
        event.preventDefault()
        if (event.dataTransfer !== null && event.dataTransfer !== undefined) event.dataTransfer.dropEffect = 'move'
        const rect = event.currentTarget.getBoundingClientRect()
        const after = event.clientX > rect.left + rect.width / 2
        setDropHint((previous) => (previous !== null && previous.docId === docId && previous.after === after
          ? previous
          : { docId, after }))
      }
      const dragLeaveDoc = (event, docId) => {
        if (event.currentTarget.contains(event.relatedTarget)) return
        setDropHint((previous) => (previous !== null && previous.docId === docId ? null : previous))
      }
      const dropDoc = (event, docId) => {
        event.preventDefault()
        const sourceId = event.dataTransfer !== null && event.dataTransfer !== undefined
          ? event.dataTransfer.getData('text/plain')
          : ''
        if (sourceId !== '' && sourceId !== docId) {
          const rect = event.currentTarget.getBoundingClientRect()
          reorderDocument(sourceId, docId, event.clientX > rect.left + rect.width / 2)
        }
        endDocDrag()
      }
      const openDocumentById = (id) => {
        if (workspace.documents[id] === undefined) {
          setNotice(en.missingLinkNotice(id))
          return
        }
        selectDocument(id)
      }
      const openCardById = (cardId) => {
        const doc = Object.values(workspace.documents ?? {})
          .find((item) => item?.meta?.cardId === cardId)
        if (doc !== undefined) {
          selectDocument(doc.id)
          return
        }
        const card = plaza?.shared?.getCard?.(cardId) ?? null
        if (card !== null) {
          setNotice(en.cardLinkNotice(card.metadata?.label ?? cardId))
          return
        }
        setNotice(en.missingCardNotice(cardId))
      }
      const openEntityById = (entityId) => {
        const doc = Object.values(workspace.documents ?? {})
          .find((item) => item?.entityId === entityId)
        if (doc !== undefined) {
          selectDocument(doc.id)
          return
        }
        const entity = plaza?.shared?.getEntity?.(entityId) ?? null
        setNotice(en.entityLinkNotice(entity?.label ?? entityId))
      }
      const updateMarkdown = (id, markdown) => {
        store.update((current) => domain.documents.setDocumentMarkdown(current, id, markdown, nowIso()))
      }
      const createDocument = (name) => {
        const id = domain.documents.normalizeDocumentFileId(name)
        if (id === '') {
          return en.invalidFileName
        }
        if (workspace.documents[id] !== undefined) {
          return en.fileExists
        }
        const cardId = plaza?.cards?.createId?.()
        store.update((current) => domain.documents.addDocument(current, {
          id,
          title: id,
          markdown: `# ${id}\n`,
          ...(typeof cardId === 'string' ? { meta: { cardId } } : {}),
        }, nowIso()))
        const next = store.getSnapshot()
        const created = next?.documents?.[id] ?? null
        onChange?.(next)
        if (created !== null && directory !== null) {
          void writeWorkspaceDocument(domain, directory, created).then(() => {
            store.markSaved(created.id, created)
          }).catch((error) => {
            setNotice(`${en.saveError}: ${errorText(error)}`)
          })
        }
        setExplorerOpen(false)
        return null
      }
      const openFileTab = (id) => {
        selectDocument(id)
        setExplorerOpen(false)
      }
      const openExplorerButton = h('button', {
        type: 'button',
        className: 'dsw-kgd-doc-add',
        title: en.openOrCreateDocument,
        'aria-label': en.openOrCreateDocument,
        onClick: () => setExplorerOpen(true),
      }, '+')

      return h('div', { className: 'dsw-kgd' },
        h('nav', { ref: navRef, className: 'dsw-kgd-nav', 'aria-label': en.documents },
          h('div', { className: 'dsw-kgd-doclist', role: 'tablist', 'aria-label': en.documents },
            docs.length === 0
              ? h('div', { className: 'dsw-kgd-note', style: { padding: '8px' } }, en.noDocuments)
              : docs.map((doc) => {
                  const fileName = domain.documents.documentFileName(doc)
                  const active = workspace.activeDocumentId === doc.id
                  const dragging = dragDocId === doc.id
                  const dirty = dirtyIds.has(doc.id)
                  const tabTitle = dirty ? `${fileName} (${en.unsavedChanges})` : fileName
                  const dropSide = dropHint !== null && dropHint.docId === doc.id && !dragging
                    ? (dropHint.after ? 'dsw-kgd-doc-tab-drop-after' : 'dsw-kgd-doc-tab-drop-before')
                    : null
                  return h('div', {
                    key: doc.id,
                    className: cx('dsw-kgd-doc-tab', active && 'dsw-kgd-doc-tab-active',
                      dragging && 'dsw-kgd-doc-tab-dragging', dropSide),
                    role: 'presentation',
                    onDragOver: (event) => dragOverDoc(event, doc.id),
                    onDragLeave: (event) => dragLeaveDoc(event, doc.id),
                    onDrop: (event) => dropDoc(event, doc.id),
                  },
                    h('button', {
                      type: 'button',
                      role: 'tab',
                      'aria-selected': active ? 'true' : 'false',
                      className: 'dsw-kgd-doc-tab-label',
                      title: tabTitle,
                      'aria-label': tabTitle,
                      draggable: true,
                      onDragStart: (event) => startDocDrag(event, doc.id),
                      onDragEnd: endDocDrag,
                      onClick: () => selectDocument(doc.id),
                    }, fileName),
                    dirty
                      ? h('span', {
                          className: 'dsw-kgd-doc-tab-dirty',
                          title: en.unsavedChanges,
                          'aria-hidden': 'true',
                        })
                      : null,
                    h('button', {
                      type: 'button',
                      className: 'dsw-kgd-doc-tab-close',
                      'aria-label': `${en.closeTab} ${fileName}`,
                      title: `${en.closeTab} ${fileName}`,
                      draggable: false,
                      onDragStart: (event) => event.preventDefault(),
                      onClick: () => closeDocumentById(doc.id),
                    }, '×'))
                }), openExplorerButton)),
        h('main', { className: 'dsw-kgd-main' },
          activeDoc === null
            ? h('div', { className: 'dsw-kgd-state' }, en.noDocumentSelected)
            : h(DocumentEditor, {
                key: activeDoc.id,
                documentId: activeDoc.id,
                initialMarkdown: activeDoc.markdown,
                plaza,
                editorChunk: domain.editor,
                onContentChange: (markdown) => updateMarkdown(activeDoc.id, markdown),
                onOpenDocument: openDocumentById,
                onOpenCard: openCardById,
                onOpenEntity: openEntityById,
              })),
        notice !== null ? h('div', { className: 'dsw-kgd-toast', role: 'status' }, notice) : null,
        explorerOpen
          ? h(DocumentExplorer, {
              directory: directory ?? '',
              files: allFiles,
              openIds: new Set(docs.map((doc) => doc.id)),
              activeId: workspace.activeDocumentId,
              onOpen: openFileTab,
              onCreate: createDocument,
              onClose: () => setExplorerOpen(false),
            })
          : null)
    }

    // ---------------------------------------------------------------------
    // Right-side editor panel
    // ---------------------------------------------------------------------
    function KgdCollapsibleSection({ title, defaultOpen = true, children }) {
      const [open, setOpen] = useState(defaultOpen)
      return h('div', { className: 'dsw-kgd-panel-section dsw-kgd-collapsible' },
        h('button', {
          type: 'button',
          className: 'dsw-kgd-section-toggle',
          'aria-expanded': open ? 'true' : 'false',
          onClick: () => setOpen((value) => !value),
        },
          h('span', { className: 'dsw-kgd-section-caret', 'aria-hidden': 'true' }, open ? '▾' : '▸'),
          title),
        open ? h('div', { className: 'dsw-kgd-section-body' }, children) : null)
    }

    function DocumentTitleField({ value, onCommit }) {
      const [draft, setDraft] = useState(value)
      const cancelRef = useRef(false)
      useEffect(() => { setDraft(value) }, [value])
      const commit = () => {
        if (cancelRef.current) {
          cancelRef.current = false
          setDraft(value)
          return
        }
        const next = draft.trim()
        if (next !== '' && next !== value) onCommit(next)
        else setDraft(value)
      }
      return h('input', {
        className: 'dsw-kgd-input',
        type: 'text',
        value: draft,
        'aria-label': en.title,
        spellCheck: false,
        onChange: (event) => setDraft(event.target.value),
        onBlur: commit,
        onKeyDown: (event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            event.currentTarget.blur()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            cancelRef.current = true
            event.currentTarget.blur()
          }
        },
      })
    }

    function DocumentEditorPanel({ record, status, onChange, plaza, workspace: plazaWorkspace }) {
      const { domain, error, retry } = useDomain()
      const { store, workspace, db, directory, loading: workspaceLoading, error: workspaceError, retry: retryWorkspace } = useWorkspaceConnection({
        workspace: plazaWorkspace,
        record,
        status,
        domain,
        plaza,
        onChange,
        persist: false,
      })
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [copyState, setCopyState] = useState('idle')

      const relationships = useMemo(() => {
        if (domain === null || workspace === null) {
          return { edges: [], outgoing: {}, incoming: {}, unresolved: [], selfReferences: [] }
        }
        return domain.documents.buildRelationships(workspace)
      }, [domain, workspace])

      const activeId = workspace?.activeDocumentId ?? null
      useEffect(() => {
        setConfirmDelete(false)
        setCopyState('idle')
      }, [activeId])

      useEffect(() => {
        if (copyState === 'idle') return undefined
        const timer = setTimeout(() => setCopyState('idle'), 1600)
        return () => clearTimeout(timer)
      }, [copyState])

      if (error !== null) {
        return h('div', { className: 'dsw-kgd-panel' },
          h('div', { className: 'dsw-kgd-note dsw-kgd-inline-error' }, `${en.loadError}: ${errorText(error)}`),
          h('div', { style: { marginTop: '6px' } },
            h('button', { type: 'button', className: 'dsw-kgd-button', onClick: retry }, en.retry)))
      }
      if (domain === null) return h('div', { className: 'dsw-kgd-panel' }, h('div', { className: 'dsw-kgd-note' }, en.loadingDomain))
      if (status === 'error' && store === null) {
        return h('div', { className: 'dsw-kgd-panel' },
          h('div', { className: 'dsw-kgd-note dsw-kgd-inline-error' }, en.recordError))
      }
      if (workspaceError !== null) {
        return h('div', { className: 'dsw-kgd-panel' },
          h('div', { className: 'dsw-kgd-note dsw-kgd-inline-error' }, `${en.workspaceError}: ${errorText(workspaceError)}`),
          h('div', { style: { marginTop: '6px' } },
            h('button', { type: 'button', className: 'dsw-kgd-button', onClick: retryWorkspace }, en.retry)))
      }
      if (workspaceLoading || store === null || workspace === null) {
        return h('div', { className: 'dsw-kgd-panel' }, h('div', { className: 'dsw-kgd-note' }, en.loadingWorkspace))
      }

      const doc = workspace.documents[activeId] ?? null
      if (doc === null) {
        return h('div', { className: 'dsw-kgd-panel' },
          h('div', { className: 'dsw-kgd-note' }, en.noActiveDocument))
      }

      const entity = db?.getEntity(doc.entityId) ?? null
      const classes = db === null ? [] : db.entityClasses(doc.entityId)
      const cardRecord = domain.documents.documentCard(doc, workspace)
      const cardRelationships = cardRecord?.relationships ?? []
      const outgoing = relationships.outgoing[doc.id] ?? []
      const incoming = relationships.incoming[doc.id] ?? []
      const docCount = workspace.documentOrder.length
      const graphStats = db?.stats() ?? { entities: 0, classes: 0 }
      const directClassIds = new Set(entity?.classIds ?? [])

      const openRelated = (id) => {
        store.update((current) => domain.documents.activateDocument(current, id))
        onChange?.(store.getSnapshot())
      }
      const commitTitle = (title) => {
        store.update((current) => domain.documents.renameDocument(current, doc.id, title, nowIso()))
      }
      const deleteDoc = () => {
        const target = doc
        store.update((current) => domain.documents.deleteDocument(current, doc.id))
        onChange?.(store.getSnapshot())
        if (target !== null && directory !== null) {
          void deleteWorkspaceDocument(domain, directory, target).then(() => {
            store.markDeleted(target.id)
          }).catch((error) => {
            console.error('dsh-kgd: could not delete document file', error)
          })
        }
      }
      const copyMarkdown = () => {
        if (typeof navigator === 'undefined' || navigator.clipboard === undefined) {
          setCopyState('failed')
          return
        }
        navigator.clipboard.writeText(doc.markdown)
          .then(() => setCopyState('copied'))
          .catch(() => setCopyState('failed'))
      }

      const relationButton = (id, direction) => {
        const target = workspace.documents[id]
        if (target !== undefined) {
          return h('button', {
            key: `${direction}:${id}`,
            type: 'button',
            className: 'dsw-kgd-relation',
            onClick: () => openRelated(id),
          },
            target.title,
            h('span', { className: 'dsw-kgd-relation-meta' },
              `${direction === 'out' ? '→' : '←'} ${entityLabel(db, target.entityId)}`))
        }
        return h('button', {
          key: `${direction}:${id}`,
          type: 'button',
          className: 'dsw-kgd-relation dsw-kgd-relation-missing',
          disabled: true,
          title: en.missingDocument,
        },
          id,
          h('span', { className: 'dsw-kgd-relation-meta' }, en.missingDocument))
      }

      return h('div', { className: 'dsw-kgd-panel' },
        h('div', { className: 'dsw-kgd-panel-section' },
          h('div', { className: 'dsw-kgd-panel-heading' }, en.cardData),
          h('div', { className: 'dsw-kgd-label' }, en.markdownSource),
          h('div', { className: 'dsw-kgd-button-row' },
            h('button', { type: 'button', className: 'dsw-kgd-button', onClick: copyMarkdown },
              copyState === 'copied' ? en.copied : (copyState === 'failed' ? en.copyFailed : en.copy))),
          h('textarea', {
            className: 'dsw-kgd-source',
            readOnly: true,
            value: doc.markdown,
            'aria-label': en.markdownSource,
          })),
        h(KgdCollapsibleSection, { title: en.metadata },
          h('label', { className: 'dsw-kgd-label' }, en.title),
          h(DocumentTitleField, { key: doc.id, value: doc.title, onCommit: commitTitle }),
          h('div', { style: { height: '8px' } }),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.file),
            h('span', { className: 'dsw-kgd-info-value dsw-kgd-mono' }, domain.documents.documentFileName(doc))),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.entity),
            h('span', { className: 'dsw-kgd-info-value' }, entity?.label ?? doc.entityId)),
          entity !== null
            ? h('div', { className: 'dsw-kgd-info-row' },
                h('span', { className: 'dsw-kgd-info-key' }, en.iri),
                h('span', { className: 'dsw-kgd-info-value dsw-kgd-mono' }, entity.iri))
            : null,
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.classes),
            h('span', { className: 'dsw-kgd-info-value' },
              classes.length === 0
                ? h('span', { className: 'dsw-kgd-note' }, '—')
                : h('span', { className: 'dsw-kgd-chip-row' },
                    classes.map((cls) => h('span', {
                      key: cls.id,
                      className: 'dsw-kgd-chip',
                      title: `${directClassIds.has(cls.id) ? 'Direct class' : 'Inherited class'} · ${cls.iri}`,
                    }, cls.label))))),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.documentId),
            h('span', { className: 'dsw-kgd-info-value dsw-kgd-mono' }, doc.id)),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.cardId),
            h('span', { className: 'dsw-kgd-info-value dsw-kgd-mono' }, doc.meta?.cardId ?? '—')),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.updated),
            h('span', { className: 'dsw-kgd-info-value' }, formatTime(doc.updatedAt)))),
        h(KgdCollapsibleSection, { title: en.relationshipsAndProperties },
          h('div', { className: 'dsw-kgd-relation-heading' },
            h('span', null, en.references),
            h('span', { className: 'dsw-kgd-relation-count' }, outgoing.length)),
          h('div', { className: 'dsw-kgd-relation-list' },
            outgoing.length === 0
              ? h('div', { className: 'dsw-kgd-note' }, en.noReferences)
              : outgoing.map((id) => relationButton(id, 'out'))),
          h('div', { className: 'dsw-kgd-relation-heading' },
            h('span', null, en.backlinks),
            h('span', { className: 'dsw-kgd-relation-count' }, incoming.length)),
          h('div', { className: 'dsw-kgd-relation-list' },
            incoming.length === 0
              ? h('div', { className: 'dsw-kgd-note' }, en.noBacklinks)
              : incoming.map((id) => relationButton(id, 'in'))),
          h('div', { className: 'dsw-kgd-note', style: { marginTop: '6px' } }, en.referenceHint),
          h('div', { className: 'dsw-kgd-relation-heading' },
            h('span', null, en.cardRelationships),
            h('span', { className: 'dsw-kgd-relation-count' }, cardRelationships.length)),
          h('div', { className: 'dsw-kgd-relation-list' },
            cardRelationships.length === 0
              ? h('div', { className: 'dsw-kgd-note' }, en.noCardRelationships)
              : cardRelationships.map((relationship, index) => h('div', {
                  key: relationship.id ?? `${relationship.predicate}-${index}`,
                  className: 'dsw-kgd-note',
                },
                  `${relationship.predicate} → ${relationship.target.kind}:${relationship.target.label ?? relationship.target.id}`))),
          h('div', { className: 'dsw-kgd-panel-heading' }, en.workspace),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.workspace),
            h('span', { className: 'dsw-kgd-info-value' }, en.workspaceStats(docCount, relationships.edges.length))),
          h('div', { className: 'dsw-kgd-info-row' },
            h('span', { className: 'dsw-kgd-info-key' }, en.graphDbLabel),
            h('span', { className: 'dsw-kgd-info-value' }, en.graphStats(graphStats.entities, graphStats.classes))),
          h('div', { className: 'dsw-kgd-note' }, en.graphDbHint),
          relationships.unresolved.length > 0
            ? h('div', { className: 'dsw-kgd-note', style: { marginTop: '6px' } },
                en.unresolvedCount(relationships.unresolved.length))
            : null,
          relationships.selfReferences.length > 0
            ? h('div', { className: 'dsw-kgd-note' }, en.selfReferences(relationships.selfReferences.length))
            : null,
          h('div', { className: 'dsw-kgd-note', style: { marginTop: '6px' } }, en.classLinksNote),
          h('div', { style: { height: '8px' } }),
          confirmDelete
            ? h('div', { className: 'dsw-kgd-confirm' },
                h('div', { className: 'dsw-kgd-note' }, en.deleteConfirm),
                h('div', { className: 'dsw-kgd-note' }, en.deleteConfirmBody),
                h('div', { className: 'dsw-kgd-confirm-actions' },
                  h('button', { type: 'button', className: 'dsw-kgd-danger', onClick: deleteDoc }, en.delete),
                  h('button', { type: 'button', className: 'dsw-kgd-button', onClick: () => setConfirmDelete(false) }, en.cancel)))
            : h('button', {
                type: 'button',
                className: 'dsw-kgd-danger',
                onClick: () => setConfirmDelete(true),
              }, en.deleteDocument)))
    }

    // ---------------------------------------------------------------------
    // Render boundary + registration
    // ---------------------------------------------------------------------
    class KgdRenderBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }
      static getDerivedStateFromError(error) {
        return { error }
      }
      componentDidCatch(error, info) {
        console.error('dsh-kgd render failed:', error, info)
      }
      render() {
        if (this.state.error === null) return this.props.children
        const error = this.state.error
        return h(React.Fragment, null,
          styles,
          h('div', {
            className: 'dsw-kgd-state dsw-kgd-state-error',
            style: { position: 'absolute', inset: 0, whiteSpace: 'pre-wrap', overflow: 'auto' },
          },
            `${this.props.label} failed to render: ${errorText(error)}`))
      }
    }

    function DocumentCanvasView(props) {
      return h(KgdRenderBoundary, { label: 'Ontology Documents canvas' },
        h(React.Fragment, null, styles, h(DocumentCanvas, props)))
    }

    function DocumentEditorView(props) {
      return h(KgdRenderBoundary, { label: 'Ontology Documents editor' },
        h(React.Fragment, null, styles, h(DocumentEditorPanel, props)))
    }

    return {
      inject: ['plazaClient'],
      apply(ctx) {
        const plaza = ctx.plazaClient
        if (plaza === undefined || typeof plaza.register !== 'function') {
          console.error('dsh-kgd: plazaClient is not available; the ontology-documents view was not registered')
          return
        }
        const dispose = plaza.register({
          id: 'kgd',
          label: en.viewLabel,
          canvas: DocumentCanvasView,
          editor: DocumentEditorView,
          openable: false,
          hideConfigSave: true,
        })
        ctx.effect(() => dispose, 'kgd: plaza data view')
      },
    }
  },
})

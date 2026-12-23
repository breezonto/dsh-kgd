/**
 * dsh-kgd — browser half (entry module).
 *
 * Adds an "Ontology Documents" data view to Plaza (dsh-plaza):
 * `plazaClient.register({ id, label, canvas, editor })`.
 *
 * The domain logic lives in package-local chunks loaded with `require.async`:
 *
 *   client.graph.js      ontology classes + graph-database factory (search)
 *   client.documents.js  document model, Markdown files, references/relationships
 *   client.editor.js     Tiptap extension config + reference insertion content
 *
 * This entry owns the React views, the per-workspace store, and the only
 * dynamic `import()` call in the bundle: Tiptap v3 from pinned esm.sh URLs.
 * Each entity is a Markdown file in the configured working directory; the
 * Host `/api/kgd` route reads/writes/deletes those files. The Markdown body
 * round-trips through @tiptap/markdown; `dsh-doc://` links are the
 * document-reference syntax that produces relationships.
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
    const directorySyncedWorkspaces = new Map()
    const directorySyncChains = new Map()

    function loadDirectoryRecord(domain, requestedDirectory) {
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
      const recordOrder = Array.isArray(record?.documentOrder) ? record.documentOrder : []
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
        workingDirectory: directory,
        documents,
        documentOrder: order,
        activeDocumentId: recordActive ?? order[0] ?? null,
      }
    }

    async function ensureFileWorkspace(domain, requestedDirectory, record) {
      const { directory, docs } = await loadDirectoryRecord(domain, requestedDirectory)
      const existing = workspaceStores.get(directory)
      if (existing !== undefined) {
        return { store: existing, workspace: existing.getSnapshot(), directory }
      }
      const workspace = buildFileWorkspace(domain, directory, docs, record)
      const store = getWorkspaceStore(directory, workspace)
      directorySyncedWorkspaces.set(directory, workspace)
      return { store, workspace, directory }
    }

    function syncWorkspaceFiles(domain, directory, next) {
      const previous = directorySyncedWorkspaces.get(directory) ?? null
      const previousDocs = previous?.documents ?? {}
      const nextDocs = next?.documents ?? {}
      const writes = []
      const deletes = []
      for (const [id, doc] of Object.entries(nextDocs)) {
        const before = previousDocs[id]
        const changed = before === undefined
          || before.markdown !== doc.markdown
          || before.title !== doc.title
          || before.updatedAt !== doc.updatedAt
          || JSON.stringify(before.meta ?? null) !== JSON.stringify(doc.meta ?? null)
        if (changed) {
          writes.push({
            name: domain.documents.documentFileName(doc),
            content: domain.documents.documentFileContent(doc),
          })
        }
      }
      for (const [id, doc] of Object.entries(previousDocs)) {
        if (nextDocs[id] === undefined) deletes.push(domain.documents.documentFileName(doc))
      }
      directorySyncedWorkspaces.set(directory, next)
      if (writes.length === 0 && deletes.length === 0) return Promise.resolve()
      const previousChain = directorySyncChains.get(directory) ?? Promise.resolve()
      const chain = previousChain.then(async () => {
        for (const file of writes) {
          await kgdRequest('/file', {
            method: 'PUT',
            body: { directory, name: file.name, content: file.content },
          })
        }
        for (const name of deletes) {
          await kgdRequest(`/file?directory=${encodeURIComponent(directory)}&name=${encodeURIComponent(name)}`, {
            method: 'DELETE',
          })
        }
      }).catch((error) => {
        console.error('dsh-kgd: file sync failed', error)
      }).finally(() => {
        if (directorySyncChains.get(directory) === chain) directorySyncChains.delete(directory)
      })
      directorySyncChains.set(directory, chain)
      return chain
    }

    // ---------------------------------------------------------------------
    // Per-workspace store (shared by the canvas and the right-side editor)
    // ---------------------------------------------------------------------
    const workspaceStores = new Map()

    function createWorkspaceStore(workspaceId, initialWorkspace) {
      let current = initialWorkspace
      let dirty = false
      let timer = null
      const persisters = new Set()
      const listeners = new Set()

      function emit() {
        for (const listener of [...listeners]) listener()
      }

      function flush() {
        if (timer !== null) {
          clearTimeout(timer)
          timer = null
        }
        if (persisters.size === 0 || !dirty || current === null) return
        dirty = false
        const [persist] = persisters
        persist(current)
      }

      function schedule(delay = 350) {
        if (timer !== null) clearTimeout(timer)
        timer = setTimeout(() => {
          timer = null
          flush()
        }, delay)
      }

      return {
        workspaceId,
        getSnapshot: () => current,
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        update(updater) {
          if (current === null) return
          const next = typeof updater === 'function' ? updater(current) : updater
          if (next === null || next === undefined || next === current) return
          current = next
          dirty = true
          emit()
          schedule()
        },
        attachPersist(fn) {
          persisters.add(fn)
          if (dirty) schedule(0)
          return () => {
            // Persist the final state through the attached persister before
            // removing it; if another component is still attached, flush() uses
            // that one and the workspace still ends up in the correct record.
            flush()
            persisters.delete(fn)
            if (persisters.size > 0 && dirty) schedule(0)
          }
        },
        flush,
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
     * Connect to the workspace store backed by the working directory's
     * Markdown files. The canvas attaches the file persister; the editor panel
     * only reads the same store. The store keeps the active tab and tab order
     * in the Plaza record and writes document content to the files.
     */
    function useWorkspaceConnection({ record, status, domain, onChange, persist = true }) {
      const [loaded, setLoaded] = useState(null)
      const [error, setError] = useState(null)
      const [tick, setTick] = useState(0)
      const onChangeRef = useRef(onChange)
      onChangeRef.current = onChange
      const requestedDirectory = typeof record?.workingDirectory === 'string' && record.workingDirectory !== ''
        ? record.workingDirectory
        : null
      const requestedDirectoryRef = useRef(requestedDirectory)
      requestedDirectoryRef.current = requestedDirectory
      const loadedRef = useRef(loaded)
      loadedRef.current = loaded

      useEffect(() => {
        if (domain === null || status !== 'ready') return undefined
        let cancelled = false
        setError(null)
        ensureFileWorkspace(domain, requestedDirectory, record).then((result) => {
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
      }, [domain, status, requestedDirectory, tick])

      useEffect(() => {
        if (loaded === null || persist !== true || domain === null) return undefined
        const store = loaded.store
        const directory = loaded.directory
        return store.attachPersist((next) => {
          void syncWorkspaceFiles(domain, directory, next)
          const currentRequest = requestedDirectoryRef.current
          const current = currentRequest === directory
            || (currentRequest === null && loadedRef.current?.directory === directory)
          if (current) onChangeRef.current?.(next)
        })
      }, [loaded, persist, domain])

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
      workingDirectory: 'Working directory',
      workingDirectoryPlaceholder: '/absolute/path/to/documents',
      apply: 'Apply',
      newFileName: 'New file name',
      createFile: 'New file',
      openExistingFile: 'Open existing Markdown file',
      invalidFileName: 'Enter a valid file name.',
      fileExists: 'A file with this name already exists.',
      closeTab: 'Close tab',
      close: 'Close',
      filterFiles: 'Filter files…',
      noFiles: 'No Markdown files in this working directory.',
      fileOpenTag: 'Open',
      noDocuments: 'No open documents. Use + to open an existing file or create a new one.',
      noDocumentSelected: 'No document selected. Use + or create a new file.',
      loadingDomain: 'Loading document model…',
      loadingWorkspace: 'Preparing documents…',
      loadingEditor: 'Loading Tiptap editor…',
      loadError: 'Could not load the document model',
      workspaceError: 'Could not load the working directory',
      editorLoadError: 'Could not load the Tiptap editor',
      recordError: 'Could not load this tab’s document workspace.',
      retry: 'Retry',
      references: 'References',
      backlinks: 'Backlinks',
      relationships: 'Relationships',
      file: 'File',
      noReferences: 'No document references yet.',
      noBacklinks: 'No other document links here yet.',
      missingDocument: 'Missing document',
      referenceHint: 'A dsh-doc:// link to another document creates a relationship.',
      metadata: 'Document metadata',
      title: 'Title',
      entity: 'Entity',
      iri: 'IRI',
      classes: 'Classes',
      documentId: 'Document ID',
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
      searchPlaceholder: 'Search entities and classes…',
      searchAria: 'Search entities and classes',
      searchAll: 'All',
      searchEntities: 'Entities',
      searchClasses: 'Classes',
      searchEntitiesSection: 'Entities',
      searchClassesSection: 'Classes',
      searchEmpty: 'No matching entities or classes.',
      searchHint: '↑↓ navigate · Enter insert · Esc close',
      entityKind: 'Entity',
      classKind: 'Class',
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
      .dsw-kgd-nav-new { flex: none; display: flex; align-items: center; gap: 6px;
        flex-wrap: wrap; min-width: 0; }
      .dsw-kgd-nav-new .dsw-kgd-newfile-input { width: 170px; max-width: 40vw; }
      .dsw-kgd-nav-new .dsw-kgd-button { width: auto; white-space: nowrap; }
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
        padding: 26px clamp(18px, 5vw, 64px) 64px; }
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
      .dsw-kgd-palette { position: fixed; z-index: 1100; width: min(420px, calc(100vw - 16px));
        max-height: min(440px, calc(100vh - 16px)); display: flex; flex-direction: column;
        overflow: hidden; border: 0; border-radius: var(--dsw-radius-lg, 12px);
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
        --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
        background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-overlay));
        backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent, 0 10px 32px rgba(0, 0, 0, 0.28));
        font-family: inherit; font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: calc(20px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-palette-search { flex: none; display: flex; align-items: center; gap: 6px;
        padding: 7px 10px 7px 12px; border-bottom: 0.5px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-search-icon { flex: none; display: inline-flex; width: 14px; height: 14px;
        align-items: center; justify-content: center; color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-input { flex: 1; min-width: 0; width: auto; box-sizing: border-box;
        border: 0; background: transparent; color: var(--dsw-alias-label-primary);
        padding: 0; font: inherit; font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: calc(20px * var(--dsw-plaza-font-scale, 1)); outline: none; }
      .dsw-kgd-palette-input::placeholder { color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-tabs { flex: none; display: flex; gap: 2px; margin: 8px 8px 0;
        padding: 4px; border-radius: var(--dsw-radius-md, 8px);
        background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-palette-tab { appearance: none; -webkit-appearance: none; flex: 1; min-width: 0;
        height: 26px; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: calc(12px * var(--dsw-plaza-font-scale, 1)); line-height: calc(18px * var(--dsw-plaza-font-scale, 1));
        font-weight: 500; cursor: pointer; white-space: nowrap;
        transition: color 120ms ease, background-color 120ms ease, box-shadow 120ms ease; }
      .dsw-kgd-palette-tab:hover { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-palette-tab-active { color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-bg-layer-1); box-shadow: var(--dsw-elevation-soft); }
      .dsw-kgd-palette-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px; }
      .dsw-kgd-palette-list { min-height: 0; overflow-y: auto; padding: 6px; margin-top: 4px; }
      .dsw-kgd-palette-section { padding: 6px 6px 3px; font-size: calc(10px * var(--dsw-plaza-font-scale, 1)); font-weight: 600;
        letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-row { appearance: none; -webkit-appearance: none; display: flex; align-items: flex-start;
        gap: 8px; width: 100%; box-sizing: border-box; border: 0;
        border-radius: var(--dsw-radius-md, 8px); background: transparent;
        color: var(--dsw-alias-label-primary); text-align: left; padding: 7px 8px; cursor: pointer; }
      .dsw-kgd-palette-row:hover, .dsw-kgd-palette-row-active {
        background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-palette-row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px; }
      .dsw-kgd-palette-kind { flex: none; margin-top: 1px; padding: 0 6px; border-radius: 999px;
        border: 0.5px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2);
        color: var(--dsw-alias-label-tertiary); font-size: calc(10px * var(--dsw-plaza-font-scale, 1)); line-height: calc(16px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-palette-body { min-width: 0; display: flex; flex-direction: column; }
      .dsw-kgd-palette-label { font-weight: 500; line-height: calc(20px * var(--dsw-plaza-font-scale, 1)); overflow-wrap: anywhere; }
      .dsw-kgd-palette-meta { margin-top: 1px; font-size: calc(11px * var(--dsw-plaza-font-scale, 1)); line-height: calc(15px * var(--dsw-plaza-font-scale, 1));
        color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
      .dsw-kgd-palette-empty { padding: 16px 12px; color: var(--dsw-alias-label-tertiary);
        text-align: center; }
      .dsw-kgd-palette-foot { flex: none; border-top: 0.5px solid var(--dsw-alias-border-l2);
        padding: 6px 10px; color: var(--dsw-alias-label-tertiary); font-size: calc(10.5px * var(--dsw-plaza-font-scale, 1));
        line-height: calc(15px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-filepicker-backdrop { position: fixed; inset: 0; z-index: 1200;
        display: flex; align-items: center; justify-content: center; padding: 24px;
        box-sizing: border-box; background: rgba(0, 0, 0, 0.35); }
      .dsw-kgd-filepicker { width: min(420px, calc(100vw - 32px));
        max-height: min(520px, calc(100vh - 48px)); display: flex; flex-direction: column;
        overflow: hidden; border: 0; border-radius: var(--dsw-radius-lg, 12px);
        --dsw-elevation-stroke-color: var(--dsw-alias-border-l1);
        --dsh-scrollbar-thumb: var(--dsw-alias-scrollbar-bg-l2);
        --dsh-scrollbar-thumb-hover: var(--dsw-alias-scrollbar-hover-l2);
        background: var(--dsw-menu-surface-fill, var(--dsw-alias-bg-overlay));
        backdrop-filter: var(--dsw-menu-backdrop-filter, none);
        color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent, 0 12px 40px rgba(0, 0, 0, 0.3));
        font-family: inherit; font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); line-height: calc(20px * var(--dsw-plaza-font-scale, 1)); }
      .dsw-kgd-filepicker-head { flex: none; display: flex; align-items: center;
        justify-content: space-between; gap: 8px; padding: 10px 12px;
        border-bottom: 0.5px solid var(--dsw-alias-border-l2); }
      .dsw-kgd-filepicker-title { font-size: calc(13px * var(--dsw-plaza-font-scale, 1)); font-weight: 600; }
      .dsw-kgd-filepicker-close { appearance: none; -webkit-appearance: none; flex: none;
        width: 24px; height: 24px; display: inline-flex; align-items: center; justify-content: center;
        border: 0; border-radius: 6px; background: transparent; padding: 0;
        color: var(--dsw-alias-label-secondary); font-size: calc(16px * var(--dsw-plaza-font-scale, 1)); line-height: 1; cursor: pointer; }
      .dsw-kgd-filepicker-close:hover { color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-filepicker-search { flex: none; box-sizing: border-box; margin: 8px 12px;
        padding: 6px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font: inherit; font-size: calc(12.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(19px * var(--dsw-plaza-font-scale, 1)); outline: none; }
      .dsw-kgd-filepicker-search:focus { border-color: var(--dsw-alias-brand-primary); }
      .dsw-kgd-filepicker-list { flex: 1; min-height: 0; overflow-y: auto; padding: 2px 6px 8px; }
      .dsw-kgd-filepicker-row { appearance: none; -webkit-appearance: none; display: flex;
        align-items: center; justify-content: space-between; gap: 8px; width: 100%;
        box-sizing: border-box; border: 0; border-radius: var(--dsw-radius-md, 8px);
        background: transparent; color: var(--dsw-alias-label-primary);
        font: inherit; font-size: calc(12.5px * var(--dsw-plaza-font-scale, 1)); line-height: calc(19px * var(--dsw-plaza-font-scale, 1)); text-align: left;
        padding: 6px 8px; cursor: pointer; }
      .dsw-kgd-filepicker-row:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-filepicker-row:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px; }
      .dsw-kgd-filepicker-row-open { color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-filepicker-open-tag { flex: none; font-size: calc(10px * var(--dsw-plaza-font-scale, 1)); line-height: calc(15px * var(--dsw-plaza-font-scale, 1));
        color: var(--dsw-alias-label-tertiary); text-transform: uppercase;
        letter-spacing: 0.06em; }
      @media (prefers-reduced-motion: reduce) {
        .dsw-kgd-palette-tab { transition: none; }
      }
      .dsw-kgd-panel { padding: 2px 0 20px; font-size: calc(12.5px * var(--dsw-plaza-font-scale, 1)); line-height: 1.55;
        color: var(--dsw-alias-label-primary); }
      .dsw-kgd-panel-section { margin-bottom: 16px; }
      .dsw-kgd-dirrow { display: flex; align-items: center; gap: 6px; }
      .dsw-kgd-dirrow .dsw-kgd-input { flex: 1; min-width: 0; width: auto; }
      .dsw-kgd-dirrow .dsw-kgd-dir-apply { width: auto; white-space: nowrap; flex: none; }
      .dsw-kgd-panel-heading { margin-bottom: 6px; font-size: calc(10.5px * var(--dsw-plaza-font-scale, 1)); font-weight: 600;
        letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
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
    // Tiptap editor + search context menu
    // ---------------------------------------------------------------------
    function DocumentEditor({
      documentId,
      initialMarkdown,
      db,
      editorChunk,
      onContentChange,
      onOpenDocument,
    }) {
      const containerRef = useRef(null)
      const editorRef = useRef(null)
      const [status, setStatus] = useState('loading')
      const [error, setError] = useState(null)
      const [retryTick, setRetryTick] = useState(0)
      const [, forceToolbar] = useState(0)
      const [palette, setPalette] = useState(null)
      const paletteRef = useRef(null)
      const searchInputRef = useRef(null)
      const activeRowRef = useRef(null)
      const selectionToolbarRef = useRef(null)
      const editorFocusedRef = useRef(false)

      const onContentChangeRef = useRef(onContentChange)
      const onOpenDocumentRef = useRef(onOpenDocument)
      onContentChangeRef.current = onContentChange
      onOpenDocumentRef.current = onOpenDocument

      const paletteQuery = palette?.query ?? ''
      const paletteFilter = palette?.filter ?? 'all'
      const searchResults = useMemo(() => {
        if (palette === null || db === null || db === undefined) return []
        const kinds = paletteFilter === 'all'
          ? ['entity', 'class']
          : [paletteFilter === 'class' ? 'class' : 'entity']
        return db.search(paletteQuery, { kinds, limit: 40 })
      }, [paletteQuery, paletteFilter, db, palette === null])

      const orderedResults = useMemo(() => {
        const entities = searchResults.filter((result) => result.kind === 'entity')
        const classes = searchResults.filter((result) => result.kind === 'class')
        return [...entities, ...classes]
      }, [searchResults])

      function openPalette() {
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
        if (typeof window !== 'undefined') {
          left = Math.max(8, Math.min(left, window.innerWidth - 406))
          top = Math.max(8, Math.min(top, window.innerHeight - 398))
        }
        setPalette({ query: '', filter: 'all', activeIndex: 0, left, top })
      }
      const openPaletteRef = useRef(openPalette)
      openPaletteRef.current = openPalette

      function closePalette(focusEditor) {
        setPalette(null)
        if (focusEditor && editorRef.current !== null) editorRef.current.commands.focus()
      }

      function insertResult(result) {
        const editor = editorRef.current
        if (editor === null || result === null || result === undefined) return
        const content = editorChunk.referenceInsertion(result)
        if (!Array.isArray(content) || content.length === 0) {
          closePalette(true)
          return
        }
        editor.chain().focus().insertContent(content).run()
        setPalette(null)
      }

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

      useEffect(() => {
        if (palette !== null && searchInputRef.current !== null) {
          searchInputRef.current.focus()
        }
      }, [palette !== null])

      useEffect(() => {
        if (palette === null) return
        const node = activeRowRef.current
        if (node !== null && typeof node.scrollIntoView === 'function') {
          node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
        }
      }, [palette?.activeIndex, palette?.query, palette?.filter, palette !== null])

      useEffect(() => {
        if (palette === null || typeof document === 'undefined') return undefined
        const onPointerDown = (event) => {
          if (paletteRef.current === null) return
          if (event.target instanceof Node && paletteRef.current.contains(event.target)) return
          setPalette(null)
        }
        document.addEventListener('mousedown', onPointerDown, true)
        return () => document.removeEventListener('mousedown', onPointerDown, true)
      }, [palette !== null])

      function handlePaletteKeyDown(event) {
        if (event.nativeEvent?.isComposing || event.isComposing) return
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          if (orderedResults.length > 0) {
            setPalette((prev) => prev === null ? prev : {
              ...prev,
              activeIndex: (prev.activeIndex + 1) % orderedResults.length,
            })
          }
          return
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault()
          if (orderedResults.length > 0) {
            setPalette((prev) => prev === null ? prev : {
              ...prev,
              activeIndex: (prev.activeIndex - 1 + orderedResults.length) % orderedResults.length,
            })
          }
          return
        }
        if (event.key === 'Enter') {
          event.preventDefault()
          event.stopPropagation()
          if (event.ctrlKey || event.metaKey) return
          const result = orderedResults[palette?.activeIndex ?? 0]
          if (result !== undefined) insertResult(result)
          return
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          closePalette(true)
        }
      }

      function setSearchFilter(filter) {
        setPalette((prev) => prev === null ? prev : { ...prev, filter, activeIndex: 0 })
      }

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

      function renderPalette() {
        if (palette === null) return null
        const rows = []
        let lastKind = null
        orderedResults.forEach((result, index) => {
          if (result.kind !== lastKind) {
            lastKind = result.kind
            rows.push(h('div', {
              key: `section-${result.kind}`,
              className: 'dsw-kgd-palette-section',
            }, result.kind === 'class' ? en.searchClassesSection : en.searchEntitiesSection))
          }
          const meta = result.kind === 'entity'
            ? [result.classLabels?.join(' · '), result.iri].filter(Boolean).join(' · ')
            : [result.superClassLabel ? `Subclass of ${result.superClassLabel}` : '', result.iri].filter(Boolean).join(' · ')
          rows.push(h('button', {
            key: `${result.kind}:${result.id}`,
            ref: index === palette.activeIndex ? activeRowRef : undefined,
            type: 'button',
            role: 'option',
            'aria-selected': index === palette.activeIndex ? 'true' : 'false',
            className: cx('dsw-kgd-palette-row', index === palette.activeIndex && 'dsw-kgd-palette-row-active'),
            onMouseDown: (event) => event.preventDefault(),
            onMouseEnter: () => setPalette((prev) => prev === null ? prev : { ...prev, activeIndex: index }),
            onClick: () => insertResult(result),
          },
            h('span', { className: 'dsw-kgd-palette-kind' }, result.kind === 'class' ? en.classKind : en.entityKind),
            h('span', { className: 'dsw-kgd-palette-body' },
              h('span', { className: 'dsw-kgd-palette-label' }, result.label),
              meta !== '' ? h('span', { className: 'dsw-kgd-palette-meta' }, meta) : null)))
        })

        return h('div', {
          ref: paletteRef,
          className: 'dsw-kgd-palette',
          role: 'dialog',
          'aria-label': en.searchAria,
          'aria-modal': 'false',
          'data-menu-material': 'translucent',
          style: { left: `${palette.left}px`, top: `${palette.top}px` },
        },
          h('div', { className: 'dsw-kgd-palette-search' },
            h('span', { className: 'dsw-kgd-palette-search-icon', 'aria-hidden': 'true' },
              h('svg', {
                viewBox: '0 0 18 18', width: 14, height: 14,
                style: { display: 'block' },
              },
                h('circle', {
                  cx: 7.5, cy: 7.5, r: 4.5,
                  fill: 'none', stroke: 'currentColor', strokeWidth: 1.4,
                }),
                h('line', {
                  x1: 10.8, y1: 10.8, x2: 15, y2: 15,
                  stroke: 'currentColor', strokeWidth: 1.4, strokeLinecap: 'round',
                }))),
            h('input', {
              ref: searchInputRef,
              className: 'dsw-kgd-palette-input',
              type: 'text',
              value: palette.query,
              placeholder: en.searchPlaceholder,
              'aria-label': en.searchAria,
              role: 'combobox',
              'aria-expanded': 'true',
              'aria-controls': 'dsw-kgd-search-results',
              autoComplete: 'off',
              spellCheck: false,
              onKeyDown: handlePaletteKeyDown,
              onChange: (event) => {
                const query = event.target.value
                setPalette((prev) => prev === null ? prev : { ...prev, query, activeIndex: 0 })
              },
            })),
          h('div', { className: 'dsw-kgd-palette-tabs', role: 'tablist', 'aria-label': 'Search scope' },
            [['all', en.searchAll], ['entity', en.searchEntities], ['class', en.searchClasses]].map(([value, label]) =>
              h('button', {
                key: value,
                type: 'button',
                role: 'tab',
                'aria-selected': palette.filter === value ? 'true' : 'false',
                className: cx('dsw-kgd-palette-tab', palette.filter === value && 'dsw-kgd-palette-tab-active'),
                onMouseDown: (event) => event.preventDefault(),
                onClick: () => setSearchFilter(value),
              }, label))),
          h('div', { id: 'dsw-kgd-search-results', className: 'dsw-kgd-palette-list', role: 'listbox' },
            rows.length > 0 ? rows : h('div', { className: 'dsw-kgd-palette-empty' }, en.searchEmpty)),
          h('div', { className: 'dsw-kgd-palette-foot' }, en.searchHint))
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
      if (status === 'ready' && editor !== null && palette === null && editorFocusedRef.current) {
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
        selectionToolbar,
        renderPalette())
    }

    function FilePickerDialog({ files, openIds, onOpen, onClose }) {
      const [query, setQuery] = useState('')
      const inputRef = useRef(null)
      useEffect(() => {
        inputRef.current?.focus()
      }, [])
      useEffect(() => {
        const onKeyDown = (event) => {
          if (event.key !== 'Escape') return
          event.preventDefault()
          onClose()
        }
        window.addEventListener('keydown', onKeyDown)
        return () => window.removeEventListener('keydown', onKeyDown)
      }, [onClose])
      const normalized = query.trim().toLowerCase()
      const visible = normalized === ''
        ? files
        : files.filter((file) => file.name.toLowerCase().includes(normalized))
      return h('div', {
        className: 'dsw-kgd-filepicker-backdrop',
        onMouseDown: (event) => {
          if (event.target === event.currentTarget) onClose()
        },
      },
        h('div', {
          className: 'dsw-kgd-filepicker',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': en.openExistingFile,
        },
          h('div', { className: 'dsw-kgd-filepicker-head' },
            h('div', { className: 'dsw-kgd-filepicker-title' }, en.openExistingFile),
            h('button', {
              type: 'button',
              className: 'dsw-kgd-filepicker-close',
              'aria-label': en.close,
              title: en.close,
              onClick: onClose,
            }, '×')),
          h('input', {
            ref: inputRef,
            type: 'search',
            className: 'dsw-kgd-filepicker-search',
            placeholder: en.filterFiles,
            'aria-label': en.filterFiles,
            value: query,
            spellCheck: false,
            onChange: (event) => setQuery(event.target.value),
          }),
          h('div', { className: 'dsw-kgd-filepicker-list' },
            visible.length === 0
              ? h('div', { className: 'dsw-kgd-palette-empty' }, en.noFiles)
              : visible.map((file) => h('button', {
                  key: file.id,
                  type: 'button',
                  className: cx('dsw-kgd-filepicker-row',
                    openIds.has(file.id) && 'dsw-kgd-filepicker-row-open'),
                  onClick: () => onOpen(file.id),
                },
                  h('span', null, file.name),
                  openIds.has(file.id)
                    ? h('span', { className: 'dsw-kgd-filepicker-open-tag' }, en.fileOpenTag)
                    : null)))))
    }

    // ---------------------------------------------------------------------
    // Canvas
    // ---------------------------------------------------------------------
    function DocumentCanvas({ record, status, onChange, registerPanelInset }) {
      const { domain, error, retry } = useDomain()
      const { store, workspace, db, loading: workspaceLoading, error: workspaceError, retry: retryWorkspace } = useWorkspaceConnection({
        record,
        status,
        domain,
        onChange,
      })
      const [newFileName, setNewFileName] = useState('')
      const [notice, setNotice] = useState(null)
      const [dragDocId, setDragDocId] = useState(null)
      const [dropHint, setDropHint] = useState(null)
      const [filePickerOpen, setFilePickerOpen] = useState(false)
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
        if (store === null) return undefined
        const flush = () => store.flush()
        const onVisibility = () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') flush()
        }
        window.addEventListener('pagehide', flush)
        document.addEventListener('visibilitychange', onVisibility)
        return () => {
          window.removeEventListener('pagehide', flush)
          document.removeEventListener('visibilitychange', onVisibility)
        }
      }, [store])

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
        .sort((left, right) => left.name.localeCompare(right.name))
      const activeDoc = workspace.activeDocumentId === null
        ? null
        : (workspace.documents[workspace.activeDocumentId] ?? null)

      const selectDocument = (id) => {
        store.update((current) => domain.documents.activateDocument(current, id))
        store.flush()
      }
      const closeDocumentById = (id) => {
        store.update((current) => domain.documents.closeDocument(current, id))
        store.flush()
        setDragDocId(null)
        setDropHint(null)
      }
      const reorderDocument = (sourceId, targetId, after) => {
        store.update((current) => domain.documents.reorderDocument(current, sourceId, targetId, after))
        store.flush()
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
      const updateMarkdown = (id, markdown) => {
        store.update((current) => domain.documents.setDocumentMarkdown(current, id, markdown, nowIso()))
      }
      const createFile = () => {
        const id = domain.documents.normalizeDocumentFileId(newFileName)
        if (id === '') {
          setNotice(en.invalidFileName)
          return
        }
        if (workspace.documents[id] !== undefined) {
          setNotice(en.fileExists)
          return
        }
        store.update((current) => domain.documents.addDocument(current, {
          id,
          title: id,
          markdown: `# ${id}\n`,
        }, nowIso()))
        store.flush()
        setNewFileName('')
      }
      const openFileTab = (id) => {
        selectDocument(id)
        setFilePickerOpen(false)
      }
      const openExistingButton = h('button', {
        type: 'button',
        className: 'dsw-kgd-doc-add',
        title: en.openExistingFile,
        'aria-label': en.openExistingFile,
        onClick: () => setFilePickerOpen(true),
      }, '+')

      return h('div', { className: 'dsw-kgd' },
        h('nav', { ref: navRef, className: 'dsw-kgd-nav', 'aria-label': en.documents },
          h('div', { className: 'dsw-kgd-nav-new' },
            h('input', {
              type: 'text',
              className: 'dsw-kgd-input dsw-kgd-newfile-input',
              value: newFileName,
              placeholder: en.newFileName,
              'aria-label': en.newFileName,
              spellCheck: false,
              onChange: (event) => setNewFileName(event.target.value),
              onKeyDown: (event) => {
                if (event.key !== 'Enter') return
                event.preventDefault()
                createFile()
              },
            }),
            h('button', {
              type: 'button',
              className: 'dsw-kgd-button dsw-kgd-newfile-button',
              disabled: newFileName.trim() === '',
              onClick: createFile,
            }, en.createFile)),
          h('div', { className: 'dsw-kgd-doclist', role: 'tablist', 'aria-label': en.documents },
            docs.length === 0
              ? h('div', { className: 'dsw-kgd-note', style: { padding: '8px' } }, en.noDocuments)
              : docs.map((doc) => {
                  const fileName = domain.documents.documentFileName(doc)
                  const active = workspace.activeDocumentId === doc.id
                  const dragging = dragDocId === doc.id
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
                      title: fileName,
                      draggable: true,
                      onDragStart: (event) => startDocDrag(event, doc.id),
                      onDragEnd: endDocDrag,
                      onClick: () => selectDocument(doc.id),
                    }, fileName),
                    h('button', {
                      type: 'button',
                      className: 'dsw-kgd-doc-tab-close',
                      'aria-label': `${en.closeTab} ${fileName}`,
                      title: `${en.closeTab} ${fileName}`,
                      draggable: false,
                      onDragStart: (event) => event.preventDefault(),
                      onClick: () => closeDocumentById(doc.id),
                    }, '×'))
                }), openExistingButton)),
        h('main', { className: 'dsw-kgd-main' },
          activeDoc === null
            ? h('div', { className: 'dsw-kgd-state' }, en.noDocumentSelected)
            : h(DocumentEditor, {
                key: activeDoc.id,
                documentId: activeDoc.id,
                initialMarkdown: activeDoc.markdown,
                db,
                editorChunk: domain.editor,
                onContentChange: (markdown) => updateMarkdown(activeDoc.id, markdown),
                onOpenDocument: openDocumentById,
              })),
        notice !== null ? h('div', { className: 'dsw-kgd-toast', role: 'status' }, notice) : null,
        filePickerOpen
          ? h(FilePickerDialog, {
              files: allFiles,
              openIds: new Set(docs.map((doc) => doc.id)),
              onOpen: openFileTab,
              onClose: () => setFilePickerOpen(false),
            })
          : null)
    }

    // ---------------------------------------------------------------------
    // Right-side editor panel
    // ---------------------------------------------------------------------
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

    function DocumentEditorPanel({ record, status, onChange }) {
      const { domain, error, retry } = useDomain()
      const { store, workspace, db, directory, loading: workspaceLoading, error: workspaceError, retry: retryWorkspace } = useWorkspaceConnection({
        record,
        status,
        domain,
        onChange,
        persist: false,
      })
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [copyState, setCopyState] = useState('idle')
      const [dirDraft, setDirDraft] = useState('')
      const currentDirectory = directory
        ?? (typeof record?.workingDirectory === 'string' ? record.workingDirectory : '')

      useEffect(() => {
        setDirDraft(currentDirectory)
      }, [currentDirectory])
      const applyDirectory = () => {
        const next = dirDraft.trim()
        if (next === '' || next === currentDirectory) return
        onChange({ workingDirectory: next, documentOrder: [], activeDocumentId: null })
      }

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

      const workingDirectorySection = h('div', { className: 'dsw-kgd-panel-section' },
        h('div', { className: 'dsw-kgd-panel-heading' }, en.workingDirectory),
        h('div', { className: 'dsw-kgd-dirrow' },
          h('input', {
            type: 'text',
            className: 'dsw-kgd-input',
            value: dirDraft,
            placeholder: en.workingDirectoryPlaceholder,
            'aria-label': en.workingDirectory,
            spellCheck: false,
            onChange: (event) => setDirDraft(event.target.value),
            onKeyDown: (event) => {
              if (event.key !== 'Enter') return
              event.preventDefault()
              applyDirectory()
            },
          }),
          h('button', {
            type: 'button',
            className: 'dsw-kgd-button dsw-kgd-dir-apply',
            disabled: dirDraft.trim() === '' || dirDraft.trim() === currentDirectory,
            onClick: applyDirectory,
          }, en.apply)))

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
          workingDirectorySection,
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
          workingDirectorySection,
          h('div', { className: 'dsw-kgd-note' }, en.noActiveDocument))
      }

      const entity = db?.getEntity(doc.entityId) ?? null
      const classes = db === null ? [] : db.entityClasses(doc.entityId)
      const outgoing = relationships.outgoing[doc.id] ?? []
      const incoming = relationships.incoming[doc.id] ?? []
      const docCount = workspace.documentOrder.length
      const graphStats = db?.stats() ?? { entities: 0, classes: 0 }
      const directClassIds = new Set(entity?.classIds ?? [])

      const openRelated = (id) => {
        store.update((current) => domain.documents.activateDocument(current, id))
        store.flush()
      }
      const commitTitle = (title) => {
        store.update((current) => domain.documents.renameDocument(current, doc.id, title, nowIso()))
        store.flush()
      }
      const deleteDoc = () => {
        store.update((current) => domain.documents.deleteDocument(current, doc.id))
        store.flush()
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
        workingDirectorySection,
        h('div', { className: 'dsw-kgd-panel-section' },
          h('div', { className: 'dsw-kgd-panel-heading' }, en.metadata),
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
            h('span', { className: 'dsw-kgd-info-key' }, en.updated),
            h('span', { className: 'dsw-kgd-info-value' }, formatTime(doc.updatedAt)))),
        h('div', { className: 'dsw-kgd-panel-section' },
          h('div', { className: 'dsw-kgd-panel-heading' }, en.relationships),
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
          h('div', { className: 'dsw-kgd-note', style: { marginTop: '6px' } }, en.referenceHint)),
        h('div', { className: 'dsw-kgd-panel-section' },
          h('div', { className: 'dsw-kgd-panel-heading' }, en.markdownSource),
          h('div', { className: 'dsw-kgd-button-row' },
            h('button', { type: 'button', className: 'dsw-kgd-button', onClick: copyMarkdown },
              copyState === 'copied' ? en.copied : (copyState === 'failed' ? en.copyFailed : en.copy))),
          h('details', { className: 'dsw-kgd-details' },
            h('summary', null, en.markdownSource),
            h('textarea', {
              className: 'dsw-kgd-source',
              readOnly: true,
              value: doc.markdown,
              'aria-label': en.markdownSource,
            }))),
        h('div', { className: 'dsw-kgd-panel-section' },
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

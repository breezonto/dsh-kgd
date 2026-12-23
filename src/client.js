/**
 * dsh-kgd — browser half (entry module).
 *
 * Adds an "Ontology Documents" data view to Plaza (dsh-plaza):
 * `plazaClient.register({ id, label, canvas, editor })`.
 *
 * The domain logic lives in package-local chunks loaded with `require.async`:
 *
 *   client.graph.js      mock graph database (entities, classes, search, seeds)
 *   client.documents.js  document model + reference/relationship rules
 *   client.editor.js     Tiptap extension config + reference insertion content
 *
 * This entry owns the React views, the per-workspace store, and the only
 * dynamic `import()` call in the bundle: Tiptap v3 from pinned esm.sh URLs.
 * The Markdown body round-trips through @tiptap/markdown; `dsh-doc://` links
 * are the document-reference syntax that produces relationships.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-kgd',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useEffect, useMemo, useRef, useState } = React

    /** Observable DOM seat for the editor toolbar rendered in the right panel. */
    function createNodeHostStore() {
      let node = null
      const listeners = new Set()
      return {
        subscribe(listener) {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
        getSnapshot() { return node },
        set(next) {
          if (node === next) return
          node = next
          for (const listener of listeners) listener()
        },
      }
    }

    const editorToolbarHostStore = createNodeHostStore()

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
          db: graph.createMockGraphDatabase(),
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

    function entityLabel(domain, id) {
      return domain?.db?.getEntity(id)?.label ?? id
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
     * Connect a component to the store for `record.workspaceId`. The canvas
     * passes `seed: true` so the first new tab gets the mock documents; the
     * editor panel only attaches to the existing store.
     */
    function useWorkspaceConnection({ record, status, domain, onChange, seed, persist = true }) {
      const [store, setStore] = useState(null)
      const seededRef = useRef(false)
      const onChangeRef = useRef(onChange)
      onChangeRef.current = onChange

      useEffect(() => {
        if (domain === null) return
        const candidate = record !== null && typeof record === 'object'
          ? domain.documents.normalizeWorkspace(record, {
              workspaceId: typeof record.workspaceId === 'string' ? record.workspaceId : 'ws-legacy',
            })
          : null
        if (candidate !== null) {
          const next = getWorkspaceStore(candidate.workspaceId, candidate)
          setStore((current) => (current === next ? current : next))
          return
        }
        if (seed !== true) {
          // The canvas seeds a new tab; until its record arrives the editor
          // panel must not keep displaying a previously selected tab's
          // workspace while the new record is loading.
          setStore((current) => (current === null ? current : null))
          return
        }
        if (seed === true && status === 'ready' && !seededRef.current) {
          seededRef.current = true
          const seeded = domain.documents.seedWorkspace(domain.db, domain.graph.DOCUMENT_SEEDS, {
            now: nowIso(),
          })
          onChangeRef.current(seeded)
          const next = getWorkspaceStore(seeded.workspaceId, seeded)
          setStore((current) => (current === next ? current : next))
        }
      }, [domain, record, status, seed])

      useEffect(() => {
        if (store === null || persist !== true) return undefined
        return store.attachPersist((next) => onChangeRef.current(next))
      }, [store, persist])

      const workspace = useWorkspaceSnapshot(store)
      return { store, workspace }
    }

    // ---------------------------------------------------------------------
    // Strings
    // ---------------------------------------------------------------------
    const en = {
      viewLabel: 'Ontology Documents',
      documents: 'Documents',
      documentsCount: (n) => `${n} document${n === 1 ? '' : 's'}`,
      relationshipsCount: (n) => `${n} relationship${n === 1 ? '' : 's'}`,
      newDocument: 'New document',
      newDocumentFor: 'Document for entity',
      chooseEntity: 'Choose an entity…',
      createOrOpen: 'Open or create',
      noDocuments: 'No documents yet. Choose an entity below to create its document.',
      noDocumentSelected: 'No document selected. Create or open a document from the list.',
      loadingDomain: 'Loading document model…',
      loadingWorkspace: 'Preparing documents…',
      loadingEditor: 'Loading Tiptap editor…',
      loadError: 'Could not load the document model',
      editorLoadError: 'Could not load the Tiptap editor',
      recordError: 'Could not load this tab’s document workspace.',
      retry: 'Retry',
      references: 'References',
      backlinks: 'Backlinks',
      relationships: 'Relationships',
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
      searchButton: 'Search',
      searchButtonTitle: 'Search entities and classes (Ctrl+Enter)',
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
      .dsw-kgd-nav-summary { flex: none; display: flex; align-items: baseline; gap: 8px; min-width: 0; }
      .dsw-kgd-nav-title { font-size: 11px; font-weight: 600; letter-spacing: 0.06em;
        text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-nav-count { font-size: 11px; line-height: 16px;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-nav-new { flex: none; display: flex; align-items: center; gap: 6px;
        flex-wrap: wrap; min-width: 0; }
      .dsw-kgd-nav-new .dsw-kgd-label { margin: 0; white-space: nowrap; }
      .dsw-kgd-nav-new .dsw-kgd-select { width: auto; min-width: 150px; max-width: 220px; }
      .dsw-kgd-nav-new .dsw-kgd-button { width: auto; white-space: nowrap; }
      .dsw-kgd-doclist { flex: 1 1 220px; display: flex; align-items: center; gap: 2px;
        min-width: 0; overflow-x: auto; overflow-y: hidden; padding: 0; }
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
        font-size: 13px; line-height: 22px; padding: 2px 4px 2px 8px; cursor: grab;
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
        border-radius: 4px; cursor: pointer; font-size: 15px; line-height: 1; padding: 0; flex: none; }
      .dsw-kgd-doc-tab-close:hover { background: var(--dsw-alias-bg-layer-3, rgba(0,0,0,0.08)); }
      .dsw-kgd-doc-tab-active .dsw-kgd-doc-tab-close { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-field { margin-bottom: 10px; }
      .dsw-kgd-label { display: block; margin-bottom: 4px; font-size: 11px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-input, .dsw-kgd-select { width: 100%; box-sizing: border-box; padding: 4px 7px;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        font-size: 12.5px; line-height: 19px; }
      .dsw-kgd-input:focus, .dsw-kgd-select:focus { outline: 1px solid var(--dsw-alias-brand-primary);
        outline-offset: 1px; }
      .dsw-kgd-button { appearance: none; -webkit-appearance: none; width: 100%;
        border: 1px solid var(--dsw-alias-border-l2); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        font-size: 12px; line-height: 22px; padding: 3px 9px; cursor: pointer; }
      .dsw-kgd-button:hover { background: var(--dsw-alias-bg-layer-1); }
      .dsw-kgd-button:disabled { opacity: 0.5; cursor: default; }
      .dsw-kgd-main { flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column; }
      .dsw-kgd-toolbar { flex: none; display: flex; align-items: center; gap: 3px; flex-wrap: wrap;
        padding: 0 0 8px; margin-bottom: 12px;
        border-bottom: 1px solid var(--dsw-alias-border-l1);
        background: transparent; }
      .dsw-kgd-tool { appearance: none; -webkit-appearance: none; border: 1px solid transparent;
        border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary);
        font-size: 11.5px; line-height: 20px; min-width: 24px; padding: 1px 6px; cursor: pointer; }
      .dsw-kgd-tool:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-tool-active { color: var(--dsw-alias-label-primary);
        border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-tool:disabled { opacity: 0.45; cursor: default; }
      .dsw-kgd-tool-sep { width: 1px; height: 16px; margin: 0 3px;
        background: var(--dsw-alias-border-l1); }
      .dsw-kgd-heading-select { width: auto; min-width: 88px; padding: 1px 4px;
        font-size: 11.5px; line-height: 20px; }
      .dsw-kgd-editor-scroll { flex: 1; min-width: 0; min-height: 0; overflow-y: auto;
        padding: 26px clamp(18px, 5vw, 64px) 64px; }
      .dsw-kgd-editor-page { max-width: 820px; margin: 0 auto; }
      .dsw-kgd-content .ProseMirror { outline: none; min-height: 300px; font-size: 14px;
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
        color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1.6; }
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
        font-family: inherit; font-size: 13px; line-height: 20px; }
      .dsw-kgd-palette-search { flex: none; display: flex; align-items: center; gap: 6px;
        padding: 7px 10px 7px 12px; border-bottom: 0.5px solid var(--dsw-alias-border-l2);
        color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-search-icon { flex: none; display: inline-flex; width: 14px; height: 14px;
        align-items: center; justify-content: center; color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-input { flex: 1; min-width: 0; width: auto; box-sizing: border-box;
        border: 0; background: transparent; color: var(--dsw-alias-label-primary);
        padding: 0; font: inherit; font-size: 13px; line-height: 20px; outline: none; }
      .dsw-kgd-palette-input::placeholder { color: var(--dsw-alias-label-tertiary); }
      .dsw-kgd-palette-tabs { flex: none; display: flex; gap: 2px; margin: 8px 8px 0;
        padding: 4px; border-radius: var(--dsw-radius-md, 8px);
        background: var(--dsw-alias-interactive-bg-hover); }
      .dsw-kgd-palette-tab { appearance: none; -webkit-appearance: none; flex: 1; min-width: 0;
        height: 26px; border: 0; border-radius: var(--dsw-radius-sm, 6px); background: transparent;
        color: var(--dsw-alias-label-secondary); font: inherit; font-size: 12px; line-height: 18px;
        font-weight: 500; cursor: pointer; white-space: nowrap;
        transition: color 120ms ease, background-color 120ms ease, box-shadow 120ms ease; }
      .dsw-kgd-palette-tab:hover { color: var(--dsw-alias-label-primary); }
      .dsw-kgd-palette-tab-active { color: var(--dsw-alias-label-primary);
        background: var(--dsw-alias-bg-layer-1); box-shadow: var(--dsw-elevation-soft); }
      .dsw-kgd-palette-tab:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary);
        outline-offset: -2px; }
      .dsw-kgd-palette-list { min-height: 0; overflow-y: auto; padding: 6px; margin-top: 4px; }
      .dsw-kgd-palette-section { padding: 6px 6px 3px; font-size: 10px; font-weight: 600;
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
        color: var(--dsw-alias-label-tertiary); font-size: 10px; line-height: 16px; }
      .dsw-kgd-palette-body { min-width: 0; display: flex; flex-direction: column; }
      .dsw-kgd-palette-label { font-weight: 500; line-height: 20px; overflow-wrap: anywhere; }
      .dsw-kgd-palette-meta { margin-top: 1px; font-size: 11px; line-height: 15px;
        color: var(--dsw-alias-label-tertiary); overflow-wrap: anywhere; }
      .dsw-kgd-palette-empty { padding: 16px 12px; color: var(--dsw-alias-label-tertiary);
        text-align: center; }
      .dsw-kgd-palette-foot { flex: none; border-top: 0.5px solid var(--dsw-alias-border-l2);
        padding: 6px 10px; color: var(--dsw-alias-label-tertiary); font-size: 10.5px;
        line-height: 15px; }
      @media (prefers-reduced-motion: reduce) {
        .dsw-kgd-palette-tab { transition: none; }
      }
      .dsw-kgd-panel { padding: 2px 0 20px; font-size: 12.5px; line-height: 1.55;
        color: var(--dsw-alias-label-primary); }
      .dsw-kgd-panel-section { margin-bottom: 16px; }
      .dsw-kgd-panel-heading { margin-bottom: 6px; font-size: 10.5px; font-weight: 600;
        letter-spacing: 0.06em; text-transform: uppercase; color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-info-row { display: flex; gap: 8px; align-items: baseline; padding: 2px 0; }
      .dsw-kgd-info-key { flex: none; width: 68px; font-size: 11px; color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-info-value { min-width: 0; overflow-wrap: anywhere; }
      .dsw-kgd-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11px; overflow-wrap: anywhere; }
      .dsw-kgd-chip-row { display: flex; flex-wrap: wrap; gap: 4px; }
      .dsw-kgd-chip { padding: 0 6px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1);
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        font-size: 10.5px; line-height: 17px; }
      .dsw-kgd-relation-list { display: flex; flex-direction: column; gap: 3px; margin-top: 4px; }
      .dsw-kgd-relation { appearance: none; -webkit-appearance: none; width: 100%; box-sizing: border-box;
        border: 1px solid var(--dsw-alias-border-l1); border-radius: 6px;
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        text-align: left; padding: 5px 7px; font-size: 12px; line-height: 17px; cursor: pointer; }
      .dsw-kgd-relation:hover { background: var(--dsw-alias-bg-layer-1); }
      .dsw-kgd-relation-meta { display: block; font-size: 10.5px; line-height: 14px;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-relation-missing { opacity: 0.65; cursor: default; }
      .dsw-kgd-note { font-size: 11px; line-height: 16px; color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-relation-heading { display: flex; align-items: center; justify-content: space-between;
        gap: 8px; margin-top: 10px; font-size: 11px; font-weight: 600;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-relation-heading:first-of-type { margin-top: 0; }
      .dsw-kgd-relation-count { font-weight: 400; opacity: 0.8; }
      .dsw-kgd-details { margin-top: 8px; }
      .dsw-kgd-details summary { cursor: pointer; font-size: 11px;
        color: var(--dsw-alias-label-secondary); }
      .dsw-kgd-source { width: 100%; box-sizing: border-box; min-height: 110px; max-height: 220px;
        margin-top: 6px; padding: 8px; resize: vertical; border: 1px solid var(--dsw-alias-border-l1);
        border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary);
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 11px; line-height: 16px; }
      .dsw-kgd-button-row { display: flex; gap: 6px; align-items: center; }
      .dsw-kgd-button-row .dsw-kgd-button { width: auto; }
      .dsw-kgd-danger { appearance: none; -webkit-appearance: none; border: 1px solid var(--dsw-alias-state-error-primary);
        border-radius: 6px; background: transparent; color: var(--dsw-alias-state-error-primary);
        font-size: 12px; line-height: 22px; padding: 3px 9px; cursor: pointer; }
      .dsw-kgd-danger:hover { background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-confirm { padding: 8px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px;
        background: var(--dsw-alias-bg-layer-2); }
      .dsw-kgd-confirm-actions { display: flex; gap: 6px; margin-top: 6px; }
      .dsw-kgd-inline-error { color: var(--dsw-alias-state-error-primary); }
      .dsw-kgd-toast { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%);
        z-index: 20; max-width: min(520px, calc(100% - 32px)); padding: 7px 12px; border-radius: 8px;
        border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-overlay);
        color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 18px;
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
      onEnsureDocument,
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
      const toolbarHost = React.useSyncExternalStore(
        editorToolbarHostStore.subscribe,
        editorToolbarHostStore.getSnapshot,
      )

      const onContentChangeRef = useRef(onContentChange)
      const onEnsureDocumentRef = useRef(onEnsureDocument)
      const onOpenDocumentRef = useRef(onOpenDocument)
      onContentChangeRef.current = onContentChange
      onEnsureDocumentRef.current = onEnsureDocument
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
        if (result.kind === 'entity' && typeof onEnsureDocumentRef.current === 'function') {
          onEnsureDocumentRef.current(result.id)
        }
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
          h('button', {
            type: 'button',
            className: 'dsw-kgd-tool',
            title: en.searchButtonTitle,
            'aria-label': en.searchButtonTitle,
            onMouseDown: (event) => event.preventDefault(),
            onClick: () => openPalette(),
          }, en.searchButton),
          h('span', { className: 'dsw-kgd-tool-sep' }),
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

      return h(React.Fragment, null,
        toolbarHost !== null && typeof ReactDOM.createPortal === 'function'
          ? ReactDOM.createPortal(renderToolbar(), toolbarHost)
          : null,
        editorBody,
        renderPalette())
    }

    // ---------------------------------------------------------------------
    // Canvas
    // ---------------------------------------------------------------------
    function DocumentCanvas({ record, status, onChange }) {
      const { domain, error, retry } = useDomain()
      const { store, workspace } = useWorkspaceConnection({
        record,
        status,
        domain,
        onChange,
        seed: true,
      })
      const [createEntityId, setCreateEntityId] = useState('')
      const [notice, setNotice] = useState(null)
      const [dragDocId, setDragDocId] = useState(null)
      const [dropHint, setDropHint] = useState(null)

      const relationships = useMemo(() => {
        if (domain === null || workspace === null) {
          return { edges: [], outgoing: {}, incoming: {}, unresolved: [], selfReferences: [] }
        }
        return domain.documents.buildRelationships(workspace)
      }, [domain, workspace])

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
      if (status === 'error' && store === null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state dsw-kgd-state-error' }, en.recordError))
      }
      if (store === null || workspace === null) {
        return h('div', { className: 'dsw-kgd' },
          h('div', { className: 'dsw-kgd-state' }, en.loadingWorkspace))
      }

      const docs = domain.documents.listDocuments(workspace)
      const activeDoc = workspace.activeDocumentId === null
        ? null
        : (workspace.documents[workspace.activeDocumentId] ?? null)
      const entities = domain.db.listEntities()

      const selectDocument = (id) => {
        store.update((current) => domain.documents.activateDocument(current, id))
        store.flush()
      }
      const deleteDocumentById = (id) => {
        store.update((current) => domain.documents.deleteDocument(current, id))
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
        const entity = domain.db.getEntity(id)
        if (entity === null) {
          if (workspace.documents[id] !== undefined) selectDocument(id)
          else setNotice(en.missingLinkNotice(id))
          return
        }
        store.update((current) => domain.documents.openOrCreateDocument(current, entity, nowIso()).workspace)
        store.flush()
      }
      const ensureDocumentForEntity = (id) => {
        const entity = domain.db.getEntity(id)
        if (entity === null) return
        store.update((current) => {
          const result = domain.documents.ensureDocument(current, entity, nowIso())
          return result.created ? result.workspace : current
        })
        store.flush()
      }
      const updateMarkdown = (id, markdown) => {
        store.update((current) => domain.documents.setDocumentMarkdown(current, id, markdown, nowIso()))
      }
      const createOrOpen = () => {
        if (createEntityId === '') return
        const entity = domain.db.getEntity(createEntityId)
        if (entity === null) return
        store.update((current) => domain.documents.openOrCreateDocument(current, entity, nowIso()).workspace)
        store.flush()
        setCreateEntityId('')
      }

      return h('div', { className: 'dsw-kgd' },
        h('nav', { className: 'dsw-kgd-nav', 'aria-label': en.documents },
          h('div', { className: 'dsw-kgd-nav-summary' },
            h('div', { className: 'dsw-kgd-nav-title' }, en.documents),
            h('div', { className: 'dsw-kgd-nav-count' },
              `${en.documentsCount(docs.length)} · ${en.relationshipsCount(relationships.edges.length)}`)),
          h('div', { className: 'dsw-kgd-nav-new' },
            h('label', { className: 'dsw-kgd-label', htmlFor: 'dsw-kgd-new-entity' }, en.newDocumentFor),
            h('select', {
              id: 'dsw-kgd-new-entity',
              className: 'dsw-kgd-select',
              value: createEntityId,
              onChange: (event) => setCreateEntityId(event.target.value),
            },
              h('option', { value: '' }, en.chooseEntity),
              entities.map((entity) => h('option', { key: entity.id, value: entity.id }, entity.label))),
            h('button', {
              type: 'button',
              className: 'dsw-kgd-button',
              disabled: createEntityId === '',
              onClick: createOrOpen,
            }, en.createOrOpen)),
          h('div', { className: 'dsw-kgd-doclist', role: 'tablist', 'aria-label': en.documents },
            docs.length === 0
              ? h('div', { className: 'dsw-kgd-note', style: { padding: '8px' } }, en.noDocuments)
              : docs.map((doc) => {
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
                      title: doc.title,
                      draggable: true,
                      onDragStart: (event) => startDocDrag(event, doc.id),
                      onDragEnd: endDocDrag,
                      onClick: () => selectDocument(doc.id),
                    }, doc.title),
                    h('button', {
                      type: 'button',
                      className: 'dsw-kgd-doc-tab-close',
                      'aria-label': `${en.deleteDocument} ${doc.title}`,
                      title: `${en.deleteDocument} ${doc.title}`,
                      draggable: false,
                      onDragStart: (event) => event.preventDefault(),
                      onClick: () => deleteDocumentById(doc.id),
                    }, '×'))
                }))),
        h('main', { className: 'dsw-kgd-main' },
          activeDoc === null
            ? h('div', { className: 'dsw-kgd-state' }, en.noDocumentSelected)
            : h(DocumentEditor, {
                key: activeDoc.id,
                documentId: activeDoc.id,
                initialMarkdown: activeDoc.markdown,
                db: domain.db,
                editorChunk: domain.editor,
                onContentChange: (markdown) => updateMarkdown(activeDoc.id, markdown),
                onEnsureDocument: ensureDocumentForEntity,
                onOpenDocument: openDocumentById,
              })),
        notice !== null ? h('div', { className: 'dsw-kgd-toast', role: 'status' }, notice) : null)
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
      const { store, workspace } = useWorkspaceConnection({
        record,
        status,
        domain,
        onChange,
        seed: false,
        persist: false,
      })
      const [confirmDelete, setConfirmDelete] = useState(false)
      const [copyState, setCopyState] = useState('idle')
      const toolbarHostRef = React.useCallback((node) => {
        editorToolbarHostStore.set(node)
      }, [])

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
      if (store === null || workspace === null) {
        return h('div', { className: 'dsw-kgd-panel' }, h('div', { className: 'dsw-kgd-note' }, en.loadingWorkspace))
      }

      const doc = workspace.documents[activeId] ?? null
      if (doc === null) {
        return h('div', { className: 'dsw-kgd-panel' },
          h('div', { className: 'dsw-kgd-note' }, en.noActiveDocument))
      }

      const entity = domain.db.getEntity(doc.entityId)
      const classes = domain.db.entityClasses(doc.entityId)
      const outgoing = relationships.outgoing[doc.id] ?? []
      const incoming = relationships.incoming[doc.id] ?? []
      const docCount = workspace.documentOrder.length
      const graphStats = domain.db.stats()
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
              `${direction === 'out' ? '→' : '←'} ${entityLabel(domain, target.entityId)}`))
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
        h('div', { className: 'dsw-kgd-panel-toolbar', ref: toolbarHostRef }),
        h('div', { className: 'dsw-kgd-panel-section' },
          h('div', { className: 'dsw-kgd-panel-heading' }, en.metadata),
          h('label', { className: 'dsw-kgd-label' }, en.title),
          h(DocumentTitleField, { key: doc.id, value: doc.title, onCommit: commitTitle }),
          h('div', { style: { height: '8px' } }),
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

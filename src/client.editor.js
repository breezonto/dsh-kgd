/**
 * dsh-kgd — `client.editor.js` (package-local chunk).
 *
 * Tiny pure seam around Tiptap. The browser entry loads @tiptap/core,
 * @tiptap/starter-kit, and @tiptap/markdown from pinned CDN URLs and passes the
 * classes in; this chunk decides how the editor is configured and how a search
 * result becomes inserted reference content. Keeping it here makes the
 * Markdown/link rules testable in Node without a DOM.
 */

window.__ModuleLoader__.load({
  id: '@local/dsh-kgd',
  chunk: 'client.editor.js',
  factory(require) {
    const TIPTAP_VERSION = '3.35.3'
    const LINK_PROTOCOLS = ['dsh-doc', 'dsh-class', 'dsh-card', 'dsh-entity']
    const REFERENCE_CLASS = 'dsw-kgd-ref'

    function buildExtensions({ StarterKit, Markdown } = {}) {
      if (StarterKit === null || typeof StarterKit !== 'object' && typeof StarterKit !== 'function') {
        throw new Error('Tiptap StarterKit is not available')
      }
      if (Markdown === null || typeof Markdown !== 'object' && typeof Markdown !== 'function') {
        throw new Error('Tiptap Markdown extension is not available')
      }
      if (typeof StarterKit.configure !== 'function') {
        throw new Error('Tiptap StarterKit does not expose configure()')
      }
      const starterKit = StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          enableClickSelection: true,
          autolink: false,
          linkOnPaste: false,
          protocols: LINK_PROTOCOLS,
          HTMLAttributes: {
            target: null,
            rel: null,
            class: REFERENCE_CLASS,
          },
        },
      })
      return [starterKit, Markdown]
    }

    /** ProseMirror content that inserts a reference label at the selection. */
    function referenceInsertion(result) {
      if (result === null || typeof result !== 'object') return []
      const kind = result.kind === 'class'
        ? 'class'
        : result.kind === 'card'
          ? 'card'
          : result.kind === 'entity'
            ? 'entity'
            : 'document'
      const id = String(result.id ?? '')
      const label = String(result.label ?? id)
      if (id === '') return []
      const protocol = kind === 'class'
        ? 'dsh-class'
        : kind === 'card'
          ? 'dsh-card'
          : kind === 'entity'
            ? 'dsh-entity'
            : 'dsh-doc'
      const href = `${protocol}://${encodeURIComponent(id)}`
      return [
        {
          type: 'text',
          text: label,
          marks: [{
            type: 'link',
            attrs: {
              href,
              target: null,
              rel: null,
              class: REFERENCE_CLASS,
            },
          }],
        },
        { type: 'text', text: ' ' },
      ]
    }

    function linkKind(href) {
      const text = String(href ?? '')
      if (text.startsWith('dsh-doc://')) return 'document'
      if (text.startsWith('dsh-class://')) return 'class'
      if (text.startsWith('dsh-card://')) return 'card'
      if (text.startsWith('dsh-entity://')) return 'entity'
      return null
    }

    return {
      TIPTAP_VERSION,
      LINK_PROTOCOLS,
      REFERENCE_CLASS,
      buildExtensions,
      referenceInsertion,
      linkKind,
    }
  },
})

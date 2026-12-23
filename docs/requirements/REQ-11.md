# REQ-11 — Shared Tiptap/ProseMirror module graph

## Summary

Load Tiptap from esm.sh instead of jsDelivr `+esm` so Core, StarterKit, and
Markdown resolve to one ProseMirror module instance per package version.

## Motivation

Opening a document failed with:

```
Could not load the Tiptap editor
Adding different instances of a keyed plugin (plugin$)
```

jsDelivr's per-package `+esm` modules resolved `prosemirror-state` to different
versions across the dependency graph (for example `prosemirror-keymap` pulled
`1.4.3` while Tiptap pulled `1.4.4`). Two PluginKey classes made ProseMirror
reject the editor's plugin configuration.

## Behaviour

- Tiptap 3.35.3 Core, StarterKit, and Markdown are still pinned to the same
  release.
- The three dynamic imports use esm.sh URLs, which canonicalize each semver
  dependency to one module URL; all Tiptap packages share the same
  prosemirror-state/model/view/transform instances.
- Opening an Ontology Documents tab creates the Tiptap editor without the
  keyed-plugin duplicate-instance error.
- The 20-second CDN timeout and error/retry UI are unchanged.

## Design notes / constraints

- Do not mix jsDelivr `+esm` Tiptap imports back into the same page.
- Keep the Tiptap version pinned and the CDN URLs in `src/client.js` only.

## Acceptance criteria

- [x] Tiptap imports use esm.sh pinned to 3.35.3.
- [x] Core, StarterKit, and Markdown resolve to a shared ProseMirror graph.
- [x] The editor opens without the keyed-plugin error.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

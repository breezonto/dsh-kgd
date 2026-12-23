# REQ-6 — Top document navigation

> Layout superseded by [REQ-12](REQ-12.md): the document tabs now live in a
> vertical left sidebar with the formatting toolbar, not a top navigation bar.

## Summary

Move the Ontology Documents navigation from the left sidebar to the top of the
view area. The document list, its counts, and the New document entity picker
now span the top; the Tiptap editor fills the area below.

## Motivation

The editor is the primary workspace and benefits from the full width. A
vertical navigation column on the left also competes with Plaza's own layout
after Plaza moved to a standalone full-width browser tab.

## Behaviour

- The Ontology Documents view renders a top navigation bar above the active
  document:
  - a summary with **Documents** and the document/relationship counts;
  - the **Document for entity** picker and **Open or create** button;
  - a horizontally scrollable strip of document tabs. Each tab shows only the
    document title and behaves like a Plaza tab: drag to reorder, `×` to
    delete (REQ-8). Bound entity and reference/backlink counts live in the
    right-side panel.
  - The summary, tabs, and New document controls share one horizontal row
    when space allows (REQ-10).
- Selecting a document in the top navigation switches the active document,
  exactly as the old left list did.
- The top bar is fixed height flex content; the Tiptap editor fills the
  remaining height, with the editor still scrolling independently. The active
  document's title/entity/IRI header is not rendered in the editor area
  (REQ-7).
- No left sidebar is rendered inside the Ontology Documents canvas.
- Persistence, relationships, search palette, and right-side metadata panel
  behavior are unchanged.

## Design notes / constraints

- Restructure `DocumentCanvas` from a row (`flex-direction: row`) to a column
  with a `<nav className="dsw-kgd-nav">` followed by `<main>`.
- Reuse the existing document-row content and document operations; only the
  container layout and classes changed.
- The tabs scroll horizontally between the summary and the New document
  controls; the row wraps at narrow widths.

## Acceptance criteria

- [x] Document navigation renders at the top of the Ontology Documents view.
- [x] Document selection, counts, and the New document entity picker still
  work.
- [x] No left document sidebar remains inside the canvas.
- [x] Editor and right-side metadata panel behavior is unchanged.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

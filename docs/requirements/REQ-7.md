# REQ-7 — Remove the editor-area document header

> **Historical note.** The read-only Markdown source box that this record
> mentions was later removed from KGD's right-side editor panel; the Markdown
> body is edited in the main editor. See Plaza's
> [`REQ-29`](../../../dsh-plaza/docs/requirements/REQ-29.md).

## Summary

Remove the active document's title/entity/relations header from the top of the
content editing area. The right-side editor panel remains the place for the
document title, entity metadata, and reference/backlink details.

## Motivation

The header duplicated information available in the top navigation and the
editor panel, and it consumed vertical space above the editor.

## Behaviour

- The editor area starts directly with the formatting toolbar and Tiptap body
  (or its loading/error state).
- The removed block contained:
  - the active document title;
  - `Describes <entity> · <iri>`;
  - `<n> references · <m> backlinks · Ctrl+Enter searches entities and classes`;
  - the `Markdown` / `Autosave` badges.
- Document title/entity/IRI metadata, references, backlinks, and Markdown
  source remain available in the right-side editor panel.
- The top document navigation bar (title, entity, counts per document) is
  unchanged.

## Design notes / constraints

- Remove `.dsw-kgd-main-head` and its child styles from `DocumentCanvas`.
- Drop now-unused UI strings (`docHint`, `entitySubtitle`, `autosave`).

## Acceptance criteria

- [x] No title/entity/count header renders above the editor toolbar.
- [x] The editor still shows its formatting toolbar and Tiptap body.
- [x] Right-side metadata panel still shows the document title/entity/IRI.

## Status

done

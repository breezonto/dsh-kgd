# REQ-23 — Card identity, shared context/search, and unified right panel

## Summary

Represent every Ontology Documents document as a Plaza **Card**, participate in
Plaza's shared context/search, and adopt the unified right-panel layout.

## Behaviour

- Every document has `meta.cardId` (`CD` + numeric serial) persisted in
  frontmatter. Missing ids are assigned through `plaza.cards.createId()` and
  then saved to the file.
- `documentCard(doc, workspace)` builds the Card:
  - `metadata`: card type, label, entity id, IRI, aliases, classes,
    description, file name, timestamps;
  - `relationships`: document, class, Card, and entity links extracted from
    the Markdown body;
  - `data.markdown`: the document body.
- KGD registers its document Cards and ontology classes via
  `plaza.shared.register('kgd:<tabId>', ...)`.
- KGD no longer renders its own palette. Ctrl+Enter calls
  `plaza.search.open({ anchor, onSelect })`; the adapter inserts
  `dsh-doc://`, `dsh-card://`, `dsh-entity://`, or `dsh-class://` depending on
  the selected result.
- Link click handling recognizes `dsh-card://` and `dsh-entity://` in addition
  to `dsh-doc://` and `dsh-class://`.
- The right panel is ordered:
  1. Card data (Markdown source);
  2. collapsible Metadata;
  3. collapsible Relationships & properties.

## Acceptance criteria

- [x] Documents carry Plaza-generated Card ids.
- [x] KGD Cards and classes are searchable from other Plaza views.
- [x] KGD's Ctrl+Enter uses Plaza's shared search palette.
- [x] Links adapt to document/card/entity/class results.
- [x] Right-panel layout matches Workbench's section order.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

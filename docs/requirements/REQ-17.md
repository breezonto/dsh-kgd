# REQ-17 — Remove the toolbar Search button

> The toolbar later moved to a selection popup ([REQ-18](REQ-18.md)); the
> Search button remains absent.

## Summary

Remove the **Search** button from the editor formatting toolbar. The search
palette remains available via **Ctrl+Enter** (Meta+Enter on macOS).

## Motivation

The Ctrl+Enter shortcut already opens the entity/class search palette; the
toolbar button duplicated that action and consumed toolbar space.

## Behaviour

- The right-panel formatting toolbar starts with the heading selector and no
  longer contains a **Search** button.
- Ctrl+Enter/Meta+Enter in the Tiptap editor still opens the search palette.
- Palette search, keyboard navigation, filtering, and label insertion are
  unchanged.

## Design notes / constraints

- Remove the toolbar search button and the now-unused `searchButton` /
  `searchButtonTitle` strings.
- Keep `openPalette` wired to the editor keyboard handler.

## Acceptance criteria

- [x] The editor toolbar has no Search button.
- [x] Ctrl+Enter still opens the palette.
- [x] Search/insertion behavior is unchanged.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

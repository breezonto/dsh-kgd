# REQ-9 — Theme-harmonious search context menu

> **Historical record.** KGD no longer renders its own search palette. Current
> **Ctrl+Enter** opens Plaza's shared search palette, owned by Plaza and
> documented by [REQ-23](REQ-23.md).

## Summary

Restyle the Ctrl+Enter search context menu to use DSH's semantic theme tokens
for its material, elevation, borders, labels, hover fills, and controls so it
matches the current light or dark theme.

## Motivation

The search palette used a flat outer border and a hard-coded black drop shadow.
Those read as a foreign surface, especially in light mode, and did not match
the rest of DSH's menu material.

## Behaviour

- The palette uses the shared menu surface fill and backdrop blur
  (`--dsw-menu-surface-fill`, `--dsw-menu-backdrop-filter`) and the shared
  prominent elevation (`--dsw-elevation-prominent`).
- The search field is a borderless input inside a themed search row with a
  search glyph and a hairline bottom border.
- Scope filters are a compact segmented control track with a raised active
  pill (`--dsw-alias-interactive-bg-hover`, `--dsw-alias-bg-layer-1`,
  `--dsw-elevation-soft`).
- Result rows use the standard menu hover fill; kind pills, labels, metadata,
  section headings, empty state, and footer use label/border tokens, with
  `--dsw-alias-label-tertiary` for secondary text.
- Focus-visible styles use the brand color; transitions are disabled under
  reduced motion.

## Design notes / constraints

- Add `data-menu-material="translucent"` to the palette root and set
  `--dsw-elevation-stroke-color` to `--dsw-alias-border-l1`, matching DSH
  menu surfaces.
- Keep the palette's positioning, keyboard handling, and result rendering
  unchanged.

## Acceptance criteria

- [x] Search palette matches DSH menu material and elevation in both themes.
- [x] Search input, filter tabs, result rows, kind pills, metadata, and footer
  use theme tokens instead of hard-coded colors.
- [x] Keyboard behavior and result insertion are unchanged.

## Status

done

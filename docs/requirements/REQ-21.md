# REQ-21 — Right panel starts below the document tabs bar

## Summary

Measure the KGD document tabs bar and tell Plaza to start the right-side editor
panel (and its collapsed rail) below that bar. The panel must not cover the
document tabs or the **+** button.

## Motivation

Plaza's editor panel is an overlay anchored to the top of the Plaza body. KGD's
tab bar is at the top of the canvas, so the open panel covered the right end of
the tab bar. The panel should begin below the provider's own top navigation.

## Behaviour

- `DocumentCanvas` measures its `.dsw-kgd-nav` element with
  `getBoundingClientRect().height` and reports the value through Plaza's
  `registerPanelInset` callback.
- The measurement is repeated with a `ResizeObserver` when the nav wraps or
  resizes; it reports 0 when the nav unmounts or the canvas unmounts.
- Plaza applies the inset as the `top` of the editor panel and rail while
  keeping `bottom: 0`, so the panel height is the remaining body height.
- The document tabs and **+** stay visible and clickable while the editor panel
  is open in either folded or unfolded state.
- The tab bar extends across Plaza's permanent right-edge rail gutter, filling
  the area above the editor panel and collapsed rail.
- The tab-bar height is not hard-coded; it adapts to wrapping, font size, and
  layout changes.

## Design notes / constraints

- Plaza exposes an optional `registerPanelInset(px)` callback to canvas
  providers; providers that do not register an inset keep the full-height
  overlay.
- No DOM measurement is done from Plaza; the provider owns the element whose
  height matters.

## Acceptance criteria

- [x] The right panel starts below the document tabs bar.
- [x] The collapsed Editor rail also starts below the tabs bar.
- [x] The inset updates when the nav height changes.
- [x] The document tabs and **+** are not occluded.
- [x] No unfilled strip remains above the right panel or its rail.

## Status

done

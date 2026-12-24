# REQ-26 — Document editor stays centered beside the right panel

## Summary

The main document editing region is horizontally centered in the canvas space
left of Plaza's right-side editor panel, and follows the panel's open/hide
transition smoothly instead of being covered by it.

## Motivation

Plaza's right-side editor is an overlay that slides in from the right. The
document page was centered across the full canvas, so opening the panel covered
part of the page and left the visible editing area off-center. The editing
region should occupy the remaining visible width and move in step with the
panel.

## Behaviour

- While the right panel is open, the document editing scroll region reserves the
  panel's overlay width on its right, so the Tiptap page is centered in the
  space left of the panel.
- The space reservation transitions with the same 0.16s ease timing as Plaza's
  panel slide, so the page moves smoothly when the panel opens or hides.
- When the panel is folded, the region uses the full canvas width (already
  shortened by Plaza's 34px editor rail) and stays centered.
- Resizing the open panel updates the available width and keeps the page
  centered.
- The document tab row and the right-panel contents keep their existing
  layouts; only the main editing region adapts.

## Design notes / constraints

- Plaza exposes `--dsw-plaza-editor-overlap` on the canvas wrapper (REQ-34):
  zero when the editor is folded, otherwise the open panel width minus the
  canvas's permanent 34px rail gutter. KGD reads this variable instead of
  hardcoding the panel width or inspecting Plaza's DOM.
- `.dsw-kgd-editor-scroll` uses the variable as `margin-right`, transitions
  that margin at 0.16s ease, and keeps its symmetric horizontal padding; the
  page's existing `max-width: 820px; margin: 0 auto` then centers it in the
  remaining width.
- The panel's overlay reduces both the scroll container and its scrollbar
  position, so the scrollbar stays visible immediately left of the panel.
- `prefers-reduced-motion: reduce` disables the margin transition.

## Acceptance criteria

- [x] The editing region is centered in the visible space left of the open
  right panel.
- [x] Opening and hiding the panel moves the region smoothly with the panel
  transition.
- [x] Resizing the panel keeps the region centered.
- [x] With the panel folded, the region is centered in the full canvas width.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

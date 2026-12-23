# REQ-22 — Follow the Plaza font-size setting

## Summary

Use Plaza's `--dsw-plaza-font-scale` CSS variable for KGD's numeric px
`font-size` and `line-height` declarations so Plaza's Appearance → Font size
setting scales the whole KGD view.

## Behaviour

- Plaza sets `--dsw-plaza-font-scale` from its Font size (px) setting
  (`px / 13`, default 1).
- KGD CSS declarations such as `font-size: 12.5px` and `line-height: 20px`
  become `calc(12.5px * var(--dsw-plaza-font-scale, 1))` and
  `calc(20px * var(--dsw-plaza-font-scale, 1))`.
- Relative `em` sizes in the Tiptap content continue to scale from the
  scaled base ProseMirror font size.
- Without the Plaza variable the fallback `1` preserves the original layout.

## Acceptance criteria

- [x] KGD tab bar, panel, toolbar, search palette, and editor text scale.
- [x] Default Plaza font size leaves KGD unchanged.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

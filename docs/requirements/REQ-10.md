# REQ-10 — Horizontal top navigation row

> Superseded by [REQ-12](REQ-12.md): the document tabs and editor toolbar are
> now vertical on the left instead of a horizontal top row.

## Summary

Place the document tabs horizontally on the same row as the **Document for
entity** picker and **Open or create** controls.

## Motivation

The navigation bar previously stacked the summary/picker row above the tab
row. The tabs and create controls are both top-level navigation actions and
should read as one horizontal toolbar, matching Plaza's tab bar.

## Behaviour

- The top navigation bar is a single horizontal flex row containing:
  - the **Documents** summary/count;
  - the horizontally scrollable document tabs;
  - the **Document for entity** picker and **Open or create** button.
- The tabs take the flexible middle space and scroll horizontally when needed;
  the create controls stay right-aligned.
- The row wraps at narrow widths, including when the view is too narrow for
  all three groups.
- Tab drag/reorder, close/delete, and document selection behavior are
  unchanged.

## Design notes / constraints

- Change `.dsw-kgd-nav` to a row with `flex-wrap: wrap`.
- Remove the now-unused `.dsw-kgd-nav-head` wrapper and keep the summary,
  tablist, and create controls as direct nav children.

## Acceptance criteria

- [x] Tabs render horizontally beside the Document for entity and Open or
  create controls.
- [x] The tabs scroll horizontally when the available width is limited.
- [x] Tab drag/reorder and close/delete still work.
- [ ] Visual confirmation in the running GUI.

## Status

in-progress (implementation complete; awaiting visual confirmation)

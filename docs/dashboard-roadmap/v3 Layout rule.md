# v3 Layout rule

Users don't pick widths or heights. Every widget has **one size**, stored with it as `size: { columns, rows }`, next to its derived `position` ([[v3 Config model]]): a new widget gets its route's default size from the catalog ([[v3 Widgets as routes]]). A size is a box: **columns × rows**.

| Size | Columns of 12 × rows | Small screens (6 columns) |
|---|---|---|
| `s` | 3 × 2 | 3 × 2 |
| `m` | 6 × 4 | 6 × 4 (full width) |
| `l` | 12 × 6 | 6 × 6 (full width) |

- A row has one fixed height (PoC: 5rem plus the gap), so a widget's height is known before it loads; its iframe gets exactly that.
- **Order + size.** Widgets are placed in their order, each at the **first free spot where it fits**, searching onwards from the previous widget, never back. Next to a taller widget, later ones fill the space under shorter ones:

```
m, s, s, s, s   →   [ m 6×4 ][ s 3×2 ][ s 3×2 ]
                   [ m     ][ s 3×2 ][ s 3×2 ]
```

- `s` is the same everywhere: four in a row on the wide grid, two on the narrow one.
- This is CSS grid's default placement. It fills gaps beside taller widgets by itself (masonry-like), and drag and drop only changes the order. The server computes the same (`core/grid.ts` `place`, checked against the browser) and stores it as `position`, ready for a later real-grid editor.
- Known weakness: placement never goes back, so some drops land unexpectedly (a gap stays beside a taller widget). A real grid editor (x/y, drop onto cells) would fix that at roughly 2–3× the editor's complexity (collisions and pushing, live preview, arrow-key moves).
- What a widget shows must fit its box; charts scale into it. Only what can't shrink (a long table) scrolls inside the widget.

PoC default sizes: KPIs `s`, charts, donuts and station widgets `m`, the sessions table `l`. Charts need more than 2 rows.

---

← [[v3 Widgets as routes]] · [[Roadmap]] · [[v3 Editor]] →

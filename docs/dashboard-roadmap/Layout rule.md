# Layout rule

A widget's `columns` is always counted out of **12**.

- **Large screens:** the grid has 12 columns; each widget takes its `columns`.
- **Small screens (≤ 64rem):** the grid has 6 columns. A widget with 6 or fewer keeps its `columns`; a widget with **more than 6 takes the full width**.

Widgets are placed in their order, left to right. A widget that doesn't fit the rest of a row starts the next row; the gap left behind stays empty, on small screens too (e.g. two 4-column widgets don't fit side by side in 6).

Each widget is as tall as its content. A widget never gets wider than its columns; content that needs more room scrolls inside the widget.

---

← [[Config model]] · [[Roadmap]] · [[Widgets and settings]] →

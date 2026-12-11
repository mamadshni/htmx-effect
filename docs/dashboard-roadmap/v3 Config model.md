# v3 Config model

One JSON document per user. Instead of v2's `type` + `columns` + `settings` ([[Config model]]), each widget is stored as **what it shows** (`href`) and **where it is and how big** (`position`, `size`).

```ts
interface DashboardConfig {
  widgets: Array<{
    id: string           // unique per user, created by the server
    href: string         // widget route + non-default query params
    position: { x: number; y: number }    // on the wide grid (12 columns), 1-based like CSS grid lines
    size: { columns: number; rows: number } // one of the sizes: 3×2, 6×4, 12×6
  }>                     // order = page order
}
```

Example:

```json
{
  "widgets": [
    { "id": "w-3f9a", "href": "/kostenvergleich", "position": { "x": 1, "y": 1 }, "size": { "columns": 6, "rows": 4 } },
    { "id": "w-77d0", "href": "/kpi-gesamtkosten", "position": { "x": 7, "y": 1 }, "size": { "columns": 3, "rows": 2 } },
    { "id": "w-81c2", "href": "/kostenvergleich?mode=ac", "position": { "x": 1, "y": 5 }, "size": { "columns": 6, "rows": 4 } }
  ]
}
```

| Field | Meaning |
|---|---|
| `widgets` | The user's widgets. **Order = page order**; for now the order decides where a widget is. |
| `id` | This widget on this page. The same route can appear many times, each with its own id. |
| `href` | Which widget (the **pathname**, a key of the registry) and its settings (the **query**). Only params that differ from the default are stored. |
| `position` | Column `x`, row `y` on the 12-column grid. **Derived for now** (see below). |
| `size` | The widget's box: `columns` of 12 × `rows`, always one of our sizes ([[v3 Layout rule]]). |

## Why the size is stored

The size belongs to the **dashboard**, not to the widget route. A route only draws itself into whatever box its iframe has; it never knows its size. So the dashboard keeps it, per widget, as columns × rows (not a name like `m`, so the document says what it means).

- A new widget gets its route's **default size** from the catalog ([[v3 Widgets as routes]]).
- The user does not change it ([[v3 Editor]]).
- A changed default in the catalog only affects widgets added after the change.

## Position: stored, derived for now

The editor works on the **order** (move, drag, add). After each change the server places the widgets in their order at the first free spot (CSS grid's placement, [[v3 Layout rule]]) and writes their `position`. The page itself still lets CSS grid place them, with the same result.

Why store it then: a later editor on a **real grid** (free x/y, drop onto cells, widgets pushed aside) needs positions. Stored from now on, the data is ready and no migration is needed when that editor comes. Until then positions are always recomputed, also when reading; a client never sends them.

## Not stored


- **Defaults of params:** they live in the route's Schema. A changed default reaches everyone who never chose otherwise.

## Rules

- **No `version` field.** The project uses event sourcing: every change to a user's config is an event, so which format a config had and has is known from its events. A format change (e.g. a renamed widget pathname) is handled there, not by a `version` + `migrate` in the document.
- Adding a field: optional.
- `id`s use only `[a-z0-9-]`.
- Reading: a stored box we don't have (or none) gets the route's default size. Saving: the editor sends the size by name (`s`/`m`/`l`); anything else is refused.

---

← [[v3 Dashboard]] · [[Roadmap]] · [[v3 Widgets as routes]] →

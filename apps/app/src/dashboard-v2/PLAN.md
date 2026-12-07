# Dashboard v2: configuration model and plan for the product

`/dashboard-v2` is the playground for the dashboard **configuration**: what is stored per user,
how it turns into a layout, and how it is changed. Widget contents are the same as `/dashboard` (v1).

## The model

Each user has one configuration: an ordered array of widget instances.

```ts
interface DashboardConfig {
  version: 1;                 // format version, for migrations
  widgets: Widget[];    // order = order on the page
}

interface Widget {
  id: string;                 // instance id, unique within the config
  type: string;               // widget type from the catalog ("ladungen", "kpi-gesamtkosten", …)
  columns: number;            // width on the 12-column grid, within the type's range
  settings: Record<string, string>; // e.g. { period: "letzte-12-monate", variant: "dc" }
}
```

Height is not stored: a row is as tall as its tallest widget.

### Layout rule (core/grid.ts)

- Widgets are placed in array order, left to right, on a 12-column grid.
- A widget that doesn't fit the rest of a row starts the next row.
- The space left at the end of a row stays empty on purpose. Later widgets never move back into it.
- This is exactly what CSS grid's default auto-placement does (`grid-column: span N`, no `dense`). The page needs no stored positions.
- At or below the breakpoint (64rem) the grid has **6** columns. Every widget keeps its width, capped at 6: on 6 columns a 5 takes 5, the next 5 starts a new row, and a 12 takes 6.

Example: 4 widgets with 5 columns each → `[1 2] [3 4]` on 12 columns, `[1] [2] [3] [4]` on 6.

### Design decisions and why

| Decision | Why |
| --- | --- |
| An **ordered list**, not x/y positions | One source of truth. It can't overlap, works the same on every screen width, and is trivial to validate. |
| A **width range per type** (`min`/`max`/`default`), any integer in it | Each widget type decides where its content stops being readable. The grid itself doesn't care. |
| An **instance `id`** separate from `type` | Edits and the DOM use a stable key. A type can appear twice later (two charts with different periods) without changing the format. |
| **Declarative settings** (lists of allowed values, the first is the default) | One generic validator and one generic control. Values are stored as plain strings. The editor panel draws its Einstellungen section from the declaration, so a new widget type or setting needs no editor code. |
| **Store only choices** (sparse `settings`) | Defaults come from the catalog and are filled in when read. Choosing the default again removes the key. A default changed later reaches everyone who never chose otherwise. |
| **Saved settings are changed in the editor only**; the dashboard's controls are **temporary** | One place changes what is stored, with Save and Cancel like the rest of the layout. The dashboard's period/view controls only change what is shown. They live in the URL (`?w-3f9a.period=vorjahr`, see `applyOverrides`), so back, reload and shared links keep them, and the server stores nothing. No note on the card: the URL is the only trace. |
| **`version` + `migrate()`** | Old rows are upgraded when read, so no bulk rewrite is needed. The v1 format (`[{widget, size, settings}]`) is already migrated as an example. |
| **Lenient read (`repair`), strict write (`validate`)** | The catalog changes over time. A stored config must never break a page: unknown types are dropped and widths are clamped. A client must never store invalid data. |
| **`revision`** (optimistic locking) | A second tab or device can't silently overwrite a newer save. The save is refused and the user decides whether to overwrite. |
| **The editor draft lives in the form**, not on the server | The form's fields, in DOM order, *are* the `Widget[]` array. There's no draft table and no cleanup. A drag only moves the card in the DOM and posts `moved:<id>`. It also works without JavaScript. |
| `core/` has **no UI and no product imports** | `config.ts` and `grid.ts` can move to the backend (and be shared with the frontend) as they are. |

### Files

| File | Role | In the product |
| --- | --- | --- |
| `core/config.ts` | Schema, migrate, repair, validate, changes (add/move/resize/remove/configure), typed errors | Take as is |
| `core/grid.ts` | Placement rule, wide/narrow grid | Take as is (server + browser) |
| `widgets/registry.ts` | What a widget type is (spec + presentation + render) | Take as is |
| `widgets/types.ts` | The widget types: one `defineType({ name, settings: { key: [options…] } })` per type (first option = default), `Widget<T>`, `widgetTypes` (one line per type), `AnyWidget` | Take as is, with the product's widget types |
| `widgets/catalog.tsx` | The 15 widget types, their ranges, settings and rendering | Replace with the real widgets |
| `widgets/data.ts` | `DashboardData` demo figures | Replace with real queries |
| `store.ts` | `DashboardConfigStore` (get / save with revision), in memory | Replace with a DB implementation behind the same interface |
| `card.tsx`, `views.tsx` | Card (drag handle, resize edge, panel "…" with width and position steppers + number fields, remove), dashboard, editor with the widget drawer | Check the card for the design system |
| `client/editor.ts` | Pointer interactions: drag to move, drag from the drawer to add, drop on the floating button to remove, drag the right edge to resize (snaps to columns), drawer search | Take as is |
| `routes.tsx` | HTTP, htmx answers, error mapping | Connect to product routing and the session user |

## Steps for the product

1. **Agree on the model** (this doc): the `Widget` fields, the 12/6 grid rule, and that height isn't stored.
2. **Storage:** a table `dashboard_config(user_id PK, config JSONB, revision INT, updated_at)`. Implement `DashboardConfigStore` on it: `save` is `UPDATE … WHERE revision = $expected`, and no row means the default.
3. **Default configuration:** decide whether it is per role or per organization. Optionally store it in a table too, so it can be changed without a deploy.
4. **Widget registry:** move the real widgets into `WidgetDefinition`s (type, category, width range, settings, render). Add permissions per type (e.g. finance widgets only for roles allowed to see them): filter in `repair` and in the editor's list.
5. **API:** `GET` the config, `PUT` the whole config with its revision (validated server-side). Map the errors: 400 for an invalid config, 409 for a revision conflict. Temporary dashboard settings need no API: they are URL parameters.
6. **Editor:** take the editor from this PoC. With the pointer: drag to move, drag the right edge to resize, drag from the drawer to add, drop on the floating button to remove. With the keyboard: each card's "…" panel (width and position as − [number] +, ⇤/⇥ for first and last, remove) and the drawer's + buttons. Every change is checked by the server.
7. **Tests:** unit tests for `core/` (as here), API tests for validation and conflicts, browser tests for the editor.
8. **Rollout:** existing users get the default config. Track format changes in `version` + `migrate`.

## Decided (review of the v1 open questions, 2026-12-07)

- **Width is a hard limit, for every widget type.** A widget never gets wider than its columns. Content that needs more room scrolls inside the card. A width that is too narrow is the user's choice, not something the grid corrects.
- **Height follows the content.** Widgets in one row each keep their own height, aligned at the top of the row; the space below the shorter ones stays empty. No height is stored or set.
- **Phones follow the same rule** as desktop: 6 columns, each widget keeps its width (capped at 6), content scrolls inside the card.
- **Editing on phones:** drag (position, resize) may not work on touch; the "…" panel (width, position, settings, remove) is the way there, so the editor is not blocked on small screens.
- **The "…" panel is each widget's settings:** width, position and remove for every widget, plus the settings its type declares (e.g. the period for Gesamtkosten).
- **Leaving the editor without saving:** the draft is discarded. No warning.
- **Defaults:** every widget type has default settings and a default width, predefined by us in one catalog. Each user has their own configuration (this JSON), picks widgets from the catalog and changes them as they like.
- **Same type more than once:** allowed for every type, each instance with its own unique `id`. How many and which is up to the user.
- **Width steps:** always 1 column.
- **Settings per type:** defined by BA/PO when a widget type is created. An implementation extends the base widget and adds settings only; it never changes the widget model (`id`, `type`, `columns`, `settings`).
- **Detail pages** ("Alle anzeigen"): linked per widget in the product, not in this PoC.

## Not in scope now

Permissions per role, data sources and freshness, how widgets load data, design-system adoption, a maximum number of widgets, browser support.

## Open questions

- **Setting value types:** today every setting is a choice from a list (stored as text). If BA/PO define a number, on/off or multi-select setting (e.g. a station filter), `settings` values need to become JSON: a format change for `version` + `migrate`. Settle the allowed setting kinds before the first such widget.

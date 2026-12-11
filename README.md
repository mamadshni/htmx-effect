# combo-htmx

Web components for server-rendered pages (htmx), and a playground app to try them.

```
apps/app                 playground: Effect HTTP server, JSX rendered to HTML, htmx
packages/design-system   @combo/design-system: the components (light DOM, no framework)
```

## Commands

```sh
pnpm install
pnpm dev         # builds the design system, then runs the app on http://localhost:3000
pnpm test        # component tests in headless Chrome (the installed one)
pnpm typecheck
```

`pnpm dev` watches the app only; after a design-system change run
`pnpm --filter @combo/design-system build` and reload.

## Design system

One script and one stylesheet (`bundle/index.js`, `bundle/index.css`) define every element.
Inputs are attributes and properties, kept in sync and checked: an invalid value is
rejected with a warning and the previous one is kept. Text is English or German, from
`locale` or the nearest `lang`. The components know nothing about htmx.

| Element | What it is |
| --- | --- |
| `ds-combobox` | Combobox whose options come from the server (e.g. htmx swaps the listbox) |
| `ds-combobox-local` | Combobox that filters its own options in the browser (`filter`: `contains` \| `starts-with`) |
| `ds-calendar`, `ds-calendar-range`, `ds-calendar-multi` | Calendar containers: one date, a range, several dates |
| `ds-calendar-month`, `ds-calendar-select-month`, `ds-calendar-select-year` | Parts placed inside a container |
| `ds-date-picker` | Form-associated date or range field (text input + calendar popover; native picker on touch) |
| `ds-bottom-sheet` | Non-modal sheet around a `[popover]`, dragged between sizes (`snap-points`, e.g. `25 50 90`) |
| `ds-modal-sheet` | Modal dialog around a `<dialog>`, always shown as a draggable bottom sheet; dragging it down closes it |

**Keyboard navigation is delegated**: one set of listeners on the document
(`src/keyboard/`) handles every combobox (`role="combobox"` → `role="listbox"`, focus stays in
the input) and every menu (`[popover][role="menu"]`, `[role="menubar"]` with `menuitem`,
`menuitemcheckbox`, `menuitemradio`), following the ARIA APG. Native checkboxes in a popover
panel get arrow keys on top of their own behaviour, without any role changes. Plain markup gets it too, also
when added later by htmx; no element needed. A form inside a popover (e.g. an editor dialog
under a filter chip) is a draft: closing the popover without saving resets it (`src/popover/draft.ts`).

Dates are `YYYY-MM-DD` strings in attributes and form values, and `Temporal.PlainDate`
(`@js-temporal/polyfill`) in JavaScript: event details, `isDateDisallowed`, `start`/`end`.

## Playground pages

| Route | Shows |
| --- | --- |
| `/` | Every component once; the server combobox is backed by `/search-options` |
| `/dashboard` | Start page of the fleet management product, after the UX concept: a fixed greeting and notice above one customizable widget grid; tables are widgets too (their heading in their card). A layout is an ordered list of widgets, each a quarter, third, half, two thirds or the full width of 12 columns, with its settings: the period (a select: months, years or days, `src/dashboard/periods.ts`) and the variant (e.g. Ladekosten / Betriebskosten), both stored with the layout (`src/dashboard/layout.ts`, independent of the widget catalog in `catalog.ts`). Plain CSS grid places the widgets in order, every row as tall as its tallest widget. The product's one breakpoint, 64rem: at and below it the same order on 2 columns (KPIs side by side, charts and tables across), layout view only. Edit mode (`/dashboard/edit`) replaces the section in place ("Widgets anpassen", htmx, the address changes with it): the grid exactly as wide as on the start page, over grey cells (12 columns, the rows the widgets take and a free one) that show where there is room; a floating button opens the widgets not on the page in a searchable panel over the page (a popover that closes when a drag starts), dragged onto the grid or added with +; on the grid moved by their handle or with their menu "…" (position, width, remove), or dropped on the floating button to remove them. Changes go into a draft: "Speichern" makes it the start page, "Abbrechen" drops it, both leave edit mode. Every change is a form post the server checks. Layouts in the `DashboardStore` service (memory), figures from `DashboardData` (demo) |
| `/dashboard-v2` | The dashboard **configuration** PoC (`src/dashboard-v2`, plan in its `PLAN.md`): per user an ordered `Widget[]` (`{ id, type, columns, settings }`, versioned, `core/config.ts`). Order and widths alone decide the layout (`core/grid.ts`): widgets fill a 12-column grid in order, one that does not fit the rest of a row starts the next, gaps at row ends stay empty; at and below 64rem the grid has 6 columns and each widget keeps its width, capped at 6. Each widget type sets a width range (e.g. KPI 2–6). Stored configs are read through `migrate` (the v1 format too) and `repair`, saved through `validate` with a revision (optimistic locking). The editor (`/dashboard-v2/edit`) keeps its draft in its form (the cards' hidden fields in page order are the array). Widgets are dragged by their handle ⠿ (the grid reflows live), resized by dragging their right edge (snaps to whole columns within the type's range), dragged in from a searchable drawer opened by the floating button (or added with +), and removed by dropping them on that button (`client/editor.ts`). Each card's panel "…" (a non-modal popover) has a **Breite** section (− [number] +, "von 12") and a **Position** section (⇤ − [number] + ⇥, "von N"): type a value (Enter or leaving the field commits it) or step by one; the panel stays open on the control used. Below them: "Widget entfernen". The server checks the typed values and says why it refuses one (no min/max on the inputs, so an out-of-range value never blocks the rest of the form). Every change posts the form with an op and the server checks it and answers with the workspace. The panel also has an **Einstellungen** section generated from the widget type's declared settings (a select for the period, a switch for the view); a change goes into the draft and redraws the card. Only choices are stored (back to the default removes the key). On the dashboard the period/view controls are temporary: they go into the URL (`?<id>.<key>=<value>`, `GET /dashboard-v2/widgets/:id` redraws one card and pushes the URL), nothing is stored (no note on the card). A switch previews the 6-column grid, and the draft shows as JSON. `/dashboard-v2/config.json` shows what is stored. `DashboardConfigStore` (memory), figures from `DashboardData` (demo) |
| `/dashboard-v3` | The alternative to v2 (`src/dashboard-v3`, plan in `docs/dashboard-roadmap/v3 *.md`): a widget is a **route** and its settings are query params. Per user only `{ widgets: [{ id, href, position: { x, y }, size: { columns, rows } }] }` (order = page order, no `version`: the product keeps the history as events). Each widget route (`/dashboard-v3/widgets/<name>`) decodes its query with a Schema built from its params (`Schema.Literals` + `withDecodingDefaultKey`, `widgets/registry.ts`): a missing param gets its default, a value not allowed is a 400. Each widget's size is stored with it (it belongs to the dashboard; the route never sees it) and is the catalog's default when added, never chosen by the user: a box of columns × rows, s 3×2, m 6×4, l 12×6, on rows of a fixed height (5rem); on the 6-column grid m and l take the full width; widgets take the first free spot in order (CSS grid's default placement, mirrored by `place` in `core/grid.ts`); the server stores the result as `position` (derived from the order for now, ready for a later real-grid editor), and their content fits the box (charts scale, only long tables scroll). The dashboard shows each widget in an `<iframe>` (`loading="lazy"`, a spinner behind it while it loads; the widget route waits a random 0.2–1.1 s to show that). Inside, a widget has no popovers, at most native selects, which change only its iframe's URL (temporary, never stored); links open in the whole window (`<base target="_top">`). Stored hrefs are never used as stored: parsed (own origin only), checked against the routes and rebuilt (`core/href.ts`), leniently on read (`repair`), strictly on save (`validate`, revision). The editor (`/dashboard-v3/edit`) is v2's without anything that changes a size: drag by ⠿, add from the drawer, drop on the floating button to remove, and a panel "…" with Position, Einstellungen (one select per param, rebuilds the href) and remove. Its preview iframes are kept across swaps (`hx-preserve`, keyed by href; with `moveBefore` they do not reload). `/dashboard-v3/config.json` shows what is stored |
| `/calendar` | Calendar and date picker API tables, live examples with their code and events |
| `/compare` | [cally](https://github.com/WickyNilliams/cally) next to our calendar, scenario by scenario |
| `/filters` | The same htmx filter form two ways, to compare with a screen reader: native checkboxes in a disclosure (recommended) and a menu of submit buttons; then chips whose label opens an editor `<dialog popover>` under them (checkboxes, combobox or text, Apply / Cancel); each example saves its own filters |
| `/range-picker` | `<app-range-picker>`: cally range calendar with relative presets (app code, not the design system) |
| `/grid` | Grid builder: two layouts of the same blocks, edited separately: 12 columns for wide screens and 6 for narrow ones. Drag blocks to place them and their right edge to set how many columns they span; blocks in the way are pushed down, a drop past the side snaps inside. Save both as a pattern: markup where each block carries its place inline (`--wide-*` / `--narrow-*` column, span, row), used with the static `client/grid-flow.css` and `client/grid-flow.ts` (`<grid-flow>`), which makes each block as tall as its content and moves only the blocks under it. Open one as a page with editable text (`/grid/patterns/:id`) |
| `/graph` | Charging sessions (Ladevorgänge) from a JSON database (`src/charge-curve/db/`: stations, sessions, meter readings at irregular times: seconds apart while the power changes, up to 20 min apart otherwise; gaps over 5 min are drawn dashed), read through the Effect service `ChargingDb` (FileSystem + Schema, typed errors, atomic writes). `/graph/sessions/:id` ("Ladeverlauf") has two views, switched in place by tabs (ARIA tabs pattern: ←/→, Home/End; each tab is also a link to `?view=graph` / `?view=table`, which the server renders): the charging curve in `<charge-chart>`, drawn with D3 (keyed joins, fixed 800 × 600 viewBox; the server draws the first SVG with the same code), and every reading in a table, ten rows a page (`<paged-table>`: page buttons with `aria-current`, page changes announced in a live region; without JavaScript all rows). The table is the chart's only data source: each row's time is a `<data value="minute,kW,kWh">`, and `<charge-chart source="<table id>">` reads them and watches the table for new rows (without `source` it reads its own `<data>` children, as on the compare page). The chart is also a `role="slider"` over the readings (keys, pointer); while it has focus it does not follow new readings, so screen readers are not interrupted every poll. The session's status is a live region that announces when it finishes. "Ladevorgang starten" plugs a car in: a simulated wallbox (a background fiber) writes readings into the database in time-lapse, and the page polls for the ones after its newest, appended as table rows out of band (`<template>`-wrapped `<tbody hx-swap-oob="beforeend:#…">`). `/graph/compare` shows one session's chart with selects for the D3 interpolation (`curve` attribute: linear, monotone, step-after, step, natural, cardinal, catmull-rom, basis) readings as points or not (`points`), and gaps between readings dashed or solid (`gaps`); they change the chart in place and the address with it. Every other page draws linear, without points. `pnpm --filter @combo/app seed` rewrites the seed; delete `apps/app/.data/` to start over from it |

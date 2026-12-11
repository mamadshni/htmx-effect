# v3 Decisions

Everything in [[Decisions]] (v2) still holds unless it is listed here.

## Answered

| Question | Answer |
|---|---|
| What is a widget? | A route. Its settings are query params with Schema defaults ([[v3 Widgets as routes]]). |
| What is stored per widget? | `id`, `href`, `position: { x, y }`, `size: { columns, rows }`, in an array: order = page order ([[v3 Config model]]). |
| Why is the size stored? | It belongs to the dashboard: a widget route only draws into the box its iframe has and never knows its size. |
| x/y? | Stored but derived from the order for now, so a later real-grid editor has them without a migration. |
| Real grid editor (drag onto cells)? | Later, maybe: better for users, roughly 2–3× the editor's complexity. For now order. |
| What is the registry keyed by? | The pathname only. The query params are listed under it. |
| How is a widget shown? | In an `<iframe>`, with a loading spinner. |
| Free widths and heights? | No. A size is columns × rows: `s` 3×2, `m` 6×4, `l` 12×6 (the same on small screens, capped at 6 columns); a row has one fixed height ([[v3 Layout rule]]). |
| Can the user change a widget's size? | No. A new widget gets its route's default size from the catalog, stored with it. |
| Editor? | As in v2, without anything that changes the size ([[v3 Editor]]). |
| Layout? | Order + size: each widget at the first free spot where it fits, onwards from the previous one (CSS grid's default placement); the result is stored as `position`. Gaps beside a taller widget fill by themselves (masonry-like). |
| Content taller than the box? | It fits the box (charts scale); only what can't shrink, like a long table, scrolls inside the widget. |
| `version` + `migrate`? | Not in v3. Event sourcing tracks which format a config had and has; format changes are handled there. |
| A full document per iframe? | Fine. CSS, htmx and the design system are cached; the cost is accepted. |
| Popovers in widgets? | None. Widgets stay simple: at most a native `<select>` (the browser draws its list, so it isn't clipped). |
| Links in a widget? | `target="_top"`: a click opens the detail page in the whole window. |
| Accessibility of iframes? | Every iframe has a `title` (the widget's title). |
| Theme and language? | Passed from the dashboard to every widget. |
| Lazy loading? | Yes, `loading="lazy"`: widgets below the fold load when scrolled into view. |
| Is a stored href trusted? | No. Parsed, checked against the registry, rebuilt. |

## Open

- The editor's open questions from v2 ([[Editor#Open questions]]).

## Out of scope for this PoC

Detail pages behind a widget's link · everything listed in [[Decisions#Out of scope for now]].

---

← [[v3 Editor]] · [[Roadmap]]

# v3 Editor

Same as the v2 [[Editor]] and [[Drag and drop]] (draft, "…" panel, add drawer, Speichern / Abbrechen / Auf Standard zurücksetzen), except that **the size can't be changed**: a widget keeps the size it got when it was added.

## Differences from v2

| v2 | v3 |
|---|---|
| "…" panel section **Breite** (− n +) | gone |
| Drag the right edge to resize | gone |
| `resize:<id>:<columns>` | gone |
| `add:<type>[:<index>]`: type's default width | `add:<name>[:<index>]`: the route's default size and default params |
| `setting:<id>:<key>:<value>` changes `settings` | same op, changes the **query of the `href`**; the default value removes the param |
| Settings form from the type's declared options | settings form from the route's **query Schema** |

Everything else (move, remove, reset, the draft in the form, one request at a time, the server as the only place with rules) is as in v2. The editor's open questions in [[Editor#Open questions]] apply to v3 too.

---

← [[v3 Layout rule]] · [[Roadmap]] · [[v3 Decisions]] →

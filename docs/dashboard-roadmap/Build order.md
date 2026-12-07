# Build order

```mermaid
flowchart LR
  A[1 Config model + core rules] --> B[2 Widget types, catalog, settings]
  A --> C[3 Storage + API]
  B --> D[4 Dashboard page]
  C --> D
  D --> E[5 Editor: draft, ops, panel, drawer, save]
  E --> F[6 Drag and drop + edge resize]
  D --> G[7 Temporary settings]
  A -.-> H[8 Migrations: at the first format change]
```

| Step                                 | Contains                                                                           | Needs                                 | Essential               |
| ------------------------------------ | ---------------------------------------------------------------------------------- | ------------------------------------- | ----------------------- |
| 1 Config model + core rules          | schema, `validate`, `repair`, `migrate` (v1 only), operations, unit tests          | –                                     | yes                     |
| 2 Widget types, catalog, settings | `Widget<T>`, one definition per type (name + setting options), catalog, sparse settings, default dashboard ([[Widgets and settings]]) | 1 | yes |
| 3 Storage + API | store interface, read/save; details after the backend discussion ([[Saving the config(DRAFT)]]) | 1, storage decision ([[Decisions]]) | yes |
| 4 Dashboard page                     | grid ([[Layout rule]]), card, the launch widgets                                   | 2, 3                                  | yes                     |
| 5 Editor | draft, "…" panel, add drawer, save/cancel/reset ([[Editor]]) | 4, the editor's open questions | yes: **first release** |
| 6 Drag and drop + resize             | [[Drag and drop]]                                                                  | 5                                     | no, the panel covers it |
| 7 Temporary settings                 | URL overrides on the dashboard                                                     | 4                                     | no                      |
| 8 Migrations                         | real `migrate` steps                                                               | a format change                       | when needed             |

- Steps 2 and 3 run in parallel after 1.
- Widget implementations run in parallel once step 2 exists.
- Settings are single select in the first version; other setting kinds come later as a format change (step 8).

---

← [[Decisions]] · back to [[Roadmap]]

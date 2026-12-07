# Decisions

## Answered

| Question                           | Answer                                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| What is stored per user?           | One document with only `version` and `widgets` ([[Config model]]). Each widget: `id`, `type`, `columns`, sparse `settings` ([[Widgets and settings]]). |
| Height stored or set?              | No. Height follows the content; widgets in a row are top-aligned, empty space below is fine.                                                           |
| Content wider than the widget?     | Scrolls inside the card. The width never grows; too narrow is the user's choice.                                                                       |
| Phones and tablets?                | 6-column grid. A widget with 6 or fewer columns keeps its width; more than 6 takes the full width. Gaps are fine. ([[Layout rule]])                    |
| Width steps?                       | Always 1 column.                                                                                                                                       |
| Same type twice?                   | Yes, any number, each with a unique `id`.                                                                                                              |
| Where are widgets defined?         | One catalog from us with defaults. Users pick from it and change their copies.                                                                         |
| Who defines a widget's settings?   | BA/PO, per type. Implementations only add settings, never change the model.                                                                            |
| How is a widget type defined?      | On its own: its name and its settings together, so a type can be added or removed alone. `Widget<T>` takes `type` and `settings` from it.              |
| What can a setting be?             | First version: single select only. The type lists all options (the first is the default); the user's widget stores one selected option.                |
| Where are settings saved?          | Only in the editor ("…" panel), sparse. On the dashboard they are temporary (URL), with no note on the card.                                           |
| How to edit on touch?              | The "…" panel (width, position, settings, remove); dragging may not work there.                                                                        |
| Edit buttons on the dashboard?     | No. Editing only through "Widgets anpassen".                                                                                                           |
| Leaving the editor without saving? | The draft is discarded, with no warning.                                                                                                               |
| Detail pages?                      | Linked per widget in the product, not in the PoC.                                                                                                      |
| `version` + `migrate`?             | Keep them; needed at the first format change.                                                                                                          |

## Open

- **Where and how the config is stored** (user data model or own table, revision, first save). To be discussed with the backend developer: [[Saving the config(DRAFT)]].
- **Editor:** where the draft is checked (server per change or browser on save), an "unsaved changes" indicator, a conflict message on save. See [[Editor#Open questions]].
- **Other setting kinds** (on/off, multi-select, number): not in the first version. When BA/PO need one, settings get a kind and the stored values become JSON values instead of text: a format change via `version` + `migrate`.

## Out of scope for now

Permissions per role · where widget data comes from and how it loads · design-system adoption · a maximum number of widgets · browser support.

---

← [[Drag and drop]] · [[Roadmap]] · [[Build order]] →

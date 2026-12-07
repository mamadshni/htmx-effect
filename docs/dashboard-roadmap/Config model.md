# Config model

One JSON document per user. It has **two fields only**: `version` and `widgets`.

```ts
interface DashboardConfig {
  version: 1             // format version
  widgets: AnyWidget[]   // order = page order; one widget: see "Widgets and settings"
}
```

Example:

```json
{
  "version": 1,
  "widgets": [
    { "id": "w-3f9a", "type": "kpi-gesamtkosten", "columns": 4, "settings": {} },
    { "id": "w-81c2", "type": "gesamtkosten", "columns": 8, "settings": { "period": "letzte-12-monate" } },
    { "id": "w-77d0", "type": "gesamtkosten", "columns": 4, "settings": { "variant": "betriebskosten" } }
  ]
}
```

## The document

| Field | Meaning |
|---|---|
| `version` | Format version. Old formats are converted on read (see [[Saving the config(DRAFT)]]). |
| `widgets` | The user's widgets. **Order = page order.** Nothing else says where a widget is. |

Not in the document:
- **The user:** the document is stored in the user's own row.
- **The grid's 12 columns:** fixed in CSS.
- **Page-wide settings:** there are none.

Each entry of `widgets` is one widget (`id`, `type`, `columns`, `settings`): see [[Widgets and settings]].

## Not stored

- **Height:** it follows the content.
- **x/y position:** it follows from order and width ([[Layout rule]]).

## Rules

- Adding a field: optional, same `version`. Changing the meaning of a field: new `version` + migration.

PoC: `core/config.ts`

---

← [[Dashboard]] · [[Roadmap]] · [[Layout rule]] →

# Saving the config 

## Layers

```mermaid
flowchart TB
  R[Routes<br/>HTTP, forms, rendering] --> C[core/config<br/>pure: validate, repair, migrate, operations]
  R --> S[DashboardConfigStore<br/>service: get, save]
  S --> DB[(dashboard_config<br/>user_id, config JSON, revision, updated_at)]
  S --> C
```

- `core/config` is pure and tested. It has no HTTP, no database and no UI code.
- The store is an interface (`get(user)`, `save(user, config, expectedRevision)`) with typed errors. The PoC keeps the data in memory; the product uses a database behind the same interface.

## Reading: lenient

```
row → JSON.parse → migrate (old version → current) → repair (fit the current catalog) → page
```

- **No row:** the default dashboard from the catalog. Nothing is written until the first save.
- **`repair`:** drops unknown types and duplicate ids, clamps widths into the range, drops settings the type no longer allows. A catalog change never breaks a stored dashboard.
- **Unreadable row:** logged, and the default is shown.

## Writing: strict

```
draft → validate → save(user, config, expectedRevision)
```

- **`validate`** refuses unknown types, duplicate ids, widths outside the range and settings that aren't allowed.
- **Whole document:** the editor always saves the complete JSON, never patches. The document is small and has one owner.
- **Optimistic locking:** `UPDATE … SET config = $1, revision = revision + 1 WHERE user_id = $2 AND revision = $expected`. 0 rows updated means someone saved in between (e.g. a second tab), and the editor shows a conflict instead of overwriting.

PoC: `store.ts`, `routes.tsx`

---

← [[Widgets and settings]] · [[Roadmap]] · [[Editor]] →

# Editor

"Widgets anpassen" opens the edit mode: a **draft** of the user's JSON. Nothing is stored until "Speichern".

## How a change works

```mermaid
sequenceDiagram
  participant B as Browser (editor form)
  participant S as Server
  B->>S: POST draft + op (e.g. resize:w-81c2:6)
  S->>S: draft from form → apply op (core) → validate
  S-->>B: redrawn grid + message + where focus goes
```

- **The draft lives in the form:** hidden fields `w.id`, `w.type`, `w.columns`, `w.settings`, in DOM order. That order *is* the array.
- **The server is the only place with rules.** The client sends the draft and one operation, and gets the redrawn grid back. A refused change comes back with a message, and the draft stays unchanged.
- **No state on the server** between requests; the draft travels with each request.
- **One request at a time:** the editor waits for the previous change, so fast clicks don't lose changes.

## Operations

All pure functions in `core/config.ts`; the panel, the drawer and drag and drop all use the same ones:

| Op                           | Does                                                  |
| ---------------------------- | ----------------------------------------------------- |
| `add:<type>[:<index>]`       | new id, type's default width, at the end or the index |
| `move:<id>:<index>`          | to a position (clamped)                               |
| `resize:<id>:<columns>`      | within the type's range, steps of 1                   |
| `remove:<id>`                |                                                       |
| `setting:<id>:<key>:<value>` | default value removes the key                         |
| `reset`                      | the default dashboard                                 |

## Buttons

- **Speichern:** validate + save with the revision ([[Saving the config(DRAFT)]]), back to the dashboard.
- **Abbrechen:** the draft is dropped. Leaving the page drops it too, with no warning.
- **Auf Standard zurücksetzen:** the default goes into the draft; it takes effect on save.

## The "…" panel per widget

- **Breite:** − [n] +
- **Position:** ⇤ − [n] + ⇥
- **Einstellungen:** generated from the type's declared settings
- **Widget entfernen**

It covers every action with keyboard and touch, so it is the fallback wherever [[Drag and drop]] doesn't work (e.g. phones).

## Adding

A side drawer lists the catalog by category, with search. "+" adds a widget at the end (`add:<type>`). The same type can be added again.

## Open questions

- **Where does the draft get checked?** Today every change goes to the server, which applies it, checks it and sends back the redrawn grid. That fits the server-rendered htmx stack and keeps the rules in one place, but costs one request per change. The alternative: keep the draft in the browser and check it only on save (faster, but the rules exist twice, in the browser and on the server).
- **"Unsaved changes" indicator?** Should the editor show whether the draft differs from what is saved (e.g. "Ungespeicherte Änderungen")?
- **Conflict on save?** If the dashboard was saved elsewhere meanwhile (e.g. a second tab), should saving show a message instead of overwriting? How it is detected depends on [[Saving the config(DRAFT)]].

PoC: `views.tsx`, `card.tsx`, `routes.tsx`, `client/editor.ts`

---

← [[Saving the config(DRAFT)]] · [[Roadmap]] · [[Drag and drop]] →

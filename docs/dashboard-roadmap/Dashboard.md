# Dashboard

A start page where each user arranges widgets from a predefined catalog. Users can add, remove, resize, move and configure widgets, by drag and drop or the "…" panel. Every user's arrangement is stored as one small JSON document.

PoC: `/dashboard-v2` (`apps/app/src/dashboard-v2/`).

## The idea in one picture

```mermaid
flowchart LR
  C[Widget types + catalog<br/>names, setting options, defaults<br/>owned by us] --> P
  DB[(One JSON per user)] -- read --> P[Dashboard page<br/>grid from order + width]
  P -- Widgets anpassen --> E[Editor<br/>draft of the JSON]
  E -- Speichern --> DB
```

- The **widget types and catalog** say which widgets exist and what each allows (width range, setting options, defaults).
- The **user's JSON** says which widgets they picked, in which order, how wide, with which non-default settings.
- The **page** draws the JSON with one layout rule. The **editor** changes a draft of the JSON and saves it whole. Open points: [[Decisions#Open]].

---

[[Roadmap]] · next: [[Config model]] →

# v3 Dashboard

Same goal as [[Dashboard]] (v2): a start page where each user arranges widgets from a predefined catalog. What changes is **what a widget is**.

- **v2:** a widget is `type` + typed `settings`, drawn by a catalog entry inside the dashboard page.
- **v3:** a widget is a **route**. Its settings are the route's **query params**, each with a default in the route's Schema. The dashboard stores the widget's `href` and its `size` (columns × rows), and shows each widget in an `<iframe>` of that size, placed in order.

PoC: `/dashboard-v3` (`apps/app/src/dashboard-v3/`), branch `dashboard-v3`.

## The idea in one picture

```mermaid
flowchart LR
  R[Widget registry<br/>pathname → title, default size, query Schema<br/>owned by us] --> P
  DB[(One JSON per user<br/>list of id + href + position + size)] -- read, check href --> P[Dashboard page<br/>grid from order + size]
  P -- one iframe per widget --> W[Widget route<br/>/kostenvergleich?mode=dc<br/>own loading, own errors]
  P -- Widgets anpassen --> E[Editor<br/>draft of the JSON]
  E -- Speichern --> DB
```

- The **registry** says which widget routes exist and, for each, the size a new widget gets and the query params it takes (with defaults).
- The **user's JSON** says which widgets they picked, in which order and size, with which non-default params (in the `href`).
- The **page** draws the grid; every widget loads itself in its iframe, with its own spinner.

## Why routes

- A widget is a normal page: it can be opened, tested and linked on its own.
- Settings are query params decoded by an Effect Schema; a param left out gets its default, so stored hrefs stay sparse without extra code.
- Controls inside a widget change only its iframe's URL, so temporary settings on the dashboard need nothing extra (v2 needed `?<id>.<key>=` overrides).

## Why iframes

- Each widget loads on its own, with a spinner and its own error, without blocking the page.
- Isolation: the same widget twice on a page can't clash (ids, CSS, scripts).

Its costs and the rules for widgets: [[v3 Decisions#Answered]].

---

[[Roadmap]] · next: [[v3 Config model]] →

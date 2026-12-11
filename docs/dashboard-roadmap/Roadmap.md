# Roadmap

Two variants. **v2** stores widget type + typed settings; **v3** stores a widget route (`href`) and its box (`size`: columns × rows). Shared ideas (one JSON per user, editor draft, save rules) are described once in the v2 notes.

## v2 (`/dashboard-v2`)

Read the notes in this order. Each one ends with a link to the next.

1. [[Dashboard]]: the idea in one picture
2. [[Config model]]: what is stored per user
3. [[Layout rule]]: how order and width become a page
4. [[Widgets and settings]]: widget types, setting options, catalog
5. [[Saving the config(DRAFT)]]: storage, reading, writing (draft, open with backend)
6. [[Editor]]: draft, operations, the "…" panel
7. [[Drag and drop]]: how dragging becomes operations
8. [[Decisions]]: answered and open questions
9. [[Build order]]: what to build first, what blocks what

### v2 build steps → where they are explained

| Step | Read |
|---|---|
| 1 Config model + core rules | [[Config model]], [[Saving the config(DRAFT)]] |
| 2 Widget types, catalog, settings | [[Widgets and settings]] |
| 3 Storage + API | [[Saving the config(DRAFT)]] |
| 4 Dashboard page | [[Layout rule]], [[Widgets and settings]] |
| 5 Editor (first release) | [[Editor]] |
| 6 Drag and drop + resize | [[Drag and drop]] |
| 7 Temporary settings | [[Widgets and settings]] |
| 8 Migrations | [[Config model]], [[Saving the config(DRAFT)]] |

## v3 (`/dashboard-v3`)

1. [[v3 Dashboard]]: widgets as routes, shown in iframes
2. [[v3 Config model]]: an array of `id` + `href` + `position` (derived for now) + `size` (columns × rows)
3. [[v3 Widgets as routes]]: registry, query Schema, checking an href
4. [[v3 Layout rule]]: fixed sizes s/m/l as columns × rows, order + size
5. [[v3 Editor]]: v2's editor without resizing
6. [[v3 Decisions]]: what differs from v2, open questions

# v3 Widgets as routes

Every widget is its own route, e.g. `/kostenvergleich`. Its settings are query params: `/kostenvergleich?mode=dc`.

## Registry

One registry from us, keyed by **pathname only**. The query is the user's settings, not part of the identity.

| Per pathname | Example (`/kostenvergleich`) |
|---|---|
| Title, description, category | Kostenvergleich, "AC- und DC-Kosten im Vergleich", Finanzen |
| Default size (given to a new widget, then stored per widget) | `m` |
| Query Schema (the settings) | `mode`: `ac` or `dc`, default `ac` |
| Labels for params and options | Modus: AC / DC |

Sketch (Effect v4):

```ts
const kostenvergleich = {
  path: "/kostenvergleich",
  title: "Kostenvergleich",
  defaultSize: "m",
  query: Schema.Struct({
    mode: Schema.Literals(["ac", "dc"]).pipe(
      Schema.withDecodingDefaultKey(Effect.succeed("ac")),
    ),
  }),
}
```

- The **same Schema** is used by the widget's route (to read its params) and by the dashboard and editor (to check hrefs and draw the settings form). One source of truth per widget.
- **Add a widget:** its route + one registry entry. **Remove one:** delete both; stored hrefs to it are dropped on read.
- First version: every param is a pick-one list (`Schema.Literals`), like v2's single select.

## Checking an href

The `href` is user data that ends up in an iframe's `src`, so it is **never used as stored**.

```
href → parse (relative, our origin only) → pathname in registry? → decode query with its Schema → rebuild href
```

- **Reading (lenient):** unknown pathname → widget dropped; unknown param → dropped; invalid value → default; a size we don't have → the default size.
- **Saving (strict):** any of these is refused.
- The rebuilt href contains only params that differ from the default (sparse).

## The widget route

- Renders a small document of its own (no navigation), since it lives in an iframe.
- **Doesn't know its size:** it fills whatever box its iframe has. The size is the dashboard's ([[v3 Config model]]).
- **Simple by rule:** no popovers, menus or dialogs. The most a widget has is a native `<select>`.
- Links open in the whole window (`target="_top"`), e.g. to the widget's detail page.
- Gets theme and language from the dashboard.

On the dashboard each widget is an `<iframe>` with the widget's title as `title`, `loading="lazy"`, and a spinner until it has loaded.

---

← [[v3 Config model]] · [[Roadmap]] · [[v3 Layout rule]] →

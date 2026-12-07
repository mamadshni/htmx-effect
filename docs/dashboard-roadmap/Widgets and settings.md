# Widgets and settings

## Widget interface

```ts
interface Widget<T extends WidgetType> {
  id: string
  type: T["name"]
  columns: number
  settings: { [K in keyof T["settings"]]: T["settings"][K][number] }   // one selected option per setting
}
```

`T` is a widget type: its name and **all options** of each setting, defined together. The widget stores its `type` and, per setting, **one selected value** out of those options. See [[#Widget types]].

| Field | Meaning | Example |
|---|---|---|
| `id` | This widget on this page. Needed because the same type can appear twice; the editor uses it to know which one was moved, resized or removed. Created by the server. | `"w-81c2"` |
| `type` | Which widget it is: the catalog entry that draws it (see [[#Catalog entry per type]]). | `"gesamtkosten"` |
| `columns` | How wide this widget is, out of the grid's 12; the user's choice within the type's range. | `8` |
| `settings` | This widget's choices, only those that **differ from the type's defaults** (sparse). | `{ "period": "letzte-12-monate" }` |

- `id`, setting keys and option values use only `[a-z0-9-]`; they end up in URLs, element ids and selectors.
- **Defaults are not stored:** they come from the catalog. A changed default reaches everyone who never chose otherwise.

## Widget types

Each widget type is defined **on its own**: its name and, for each setting, every option it allows. The first option is the default.

```ts
interface WidgetType {
  name: string
  settings: Record<string, string[]>   // setting → all its options
}

// one definition per type, e.g. one file each
interface Ladungen {
  name: "ladungen"
  settings: {
    period:  ["letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr"]
    variant: ["ac", "dc"]
  }
}

interface Gesamtkosten {
  name: "gesamtkosten"
  settings: {
    period:  ["letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr"]
    variant: ["ladekosten", "betriebskosten"]
  }
}

interface Stationsstatus {
  name: "stationsstatus"
  settings: {}                         // no settings
}

// the widgets a dashboard can hold: one line per type
type AnyWidget =
  | Widget<Ladungen>
  | Widget<Gesamtkosten>
  | Widget<Stationsstatus>
```

**Options vs. selection.** The type says what *can* be chosen; the user's config says what *was* chosen:

|                           | `period` of `ladungen`                                                 |
| ------------------------- | ---------------------------------------------------------------------- |
| Type definition (options) | `["letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr"]` |
| User's widget (selection) | `"letzte-12-monate"`                                                   |

```json
{ "id": "w-81c2", "type": "ladungen", "columns": 8, "settings": { "period": "letzte-12-monate" } }
```

- **First version: single select only.** Every setting is "pick one option". On/off or multi-select settings come later as other setting kinds (see [[Decisions]]).
- **Add a type:** its definition + one line in `AnyWidget` + its catalog entry. Nothing else changes.
- **Remove a type:** delete those three. Stored widgets of that type are dropped when a config is read ([[Saving the config(DRAFT)]]).
- `Widget<Ladungen>` only accepts a `period` from its four options and `variant: "ac" | "dc"`. Anything else is refused by TypeScript, and by validation when the JSON is read.
- BA/PO define a type's settings and their options when it is created.
- **The base never changes.** A type defines settings only, never fields next to `id`, `type`, `columns`, `settings`.

## Catalog entry per type

Next to its interface, each type has one catalog entry, owned by us, with what is not stored per user:

| | Example (`gesamtkosten`) |
|---|---|
| Width range + default | 3–12, default 4 |
| Labels for settings and options | Zeitraum: Letzte 6 Monate, …; Ansicht: Ladekosten / Betriebskosten |
| Title, description, category | Gesamtkosten, "Kosten pro Monat …", Finanzen |
| Render | draws the widget from its settings (defaults filled in) |

Validation, the editor panel and the add drawer all read the catalog. The grid, storage and editor need no change when a type is added or removed.

The catalog is typed by the same definitions: one entry per type in `AnyWidget`. TypeScript refuses a missing or extra entry, a missing setting declaration, an option value the setting doesn't have, and in `render` a comparison like `s.variant === "dc"` on a type without `dc`. Stored JSON is still checked at runtime (`validate`, `repair`), because it comes from outside.

## Settings

- **Defaults:** the first option of each setting in the type definition. `settingsOf(widget)` = the defaults + the stored selections.
- **Sparse:** choosing the default again removes the key from the JSON.
- **Validation:** a selected value must be one of that setting's options in the type definition.
- **Generic UI:** one select and one switch draw any declared setting, in the editor panel and on the card.
- **Where they change:**
  - Saved only in the [[Editor]] (panel section "Einstellungen").
  - On the dashboard the same controls are **temporary**: they go into the URL (`?w-81c2.period=vorjahr`) and are never stored.

PoC: `widgets/types.ts` (one definition per type, `Widget<T>`, `widgetTypes`, `AnyWidget`). There each definition is a value, `defineType({ name, settings })`, and its type is `typeof` it, so the options also exist at runtime for validation and the editor. `widgets/catalog.tsx` (one entry per type, with labels and render), `widgets/registry.ts`, `core/config.ts` (rules, id pattern).

---

← [[Layout rule]] · [[Roadmap]] · [[Saving the config(DRAFT)]] →

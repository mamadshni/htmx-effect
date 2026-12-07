/**
 * The dashboard configuration: what is stored per user, and the rules for changing it.
 *
 * A configuration is an ordered list of widgets. Each widget is an instance of a widget type
 * (a KPI, a chart, a table … from the catalog) with its width in columns of the 12-column grid
 * and its settings (period, variant …). The order is the order on the page; where a widget
 * lands follows from the order and the widths alone (grid.ts). Height is not stored: a row is
 * as tall as its tallest widget.
 *
 *   { version: 1, widgets: [
 *       { id: "a1b2", type: "kpi-gesamtkosten", columns: 4, settings: { period: "vormonat" } },
 *       { id: "c3d4", type: "ladungen", columns: 8, settings: { variant: "dc" } } ] }
 *
 * This file knows nothing about which widget types exist or how they look: it gets their
 * specs (allowed widths, allowed settings) passed in, so it can move to the product's backend
 * unchanged and be shared with its frontend.
 *
 * - `id` names the instance, not the type: it is the stable key for edits and the DOM, and it
 *   lets a type show up twice later (two charts with different periods) without a new format.
 * - `version` is the format's version. Stored configurations are read through `migrate`, so
 *   the format can change without rewriting every row at once.
 * - Stored configurations are read leniently (`repair`, the catalog changes over time) and
 *   written strictly (`validate`, a client must not store what the rules refuse).
 */

import { Data, Effect, Schema } from "effect";
import { MAX_COLUMNS } from "./grid.js";

// ---- what the rules need to know about a widget type ----

export interface WidgetSpec {
  readonly type: string;
  /** the widths it may have, in columns of 12, and the one it gets when added */
  readonly columns: { readonly min: number; readonly max: number; readonly default: number };
  /** what a user can set on it and the values allowed; the first value is the default */
  readonly settings: Readonly<Record<string, ReadonlyArray<string>>>;
}

export type Specs = ReadonlyMap<string, WidgetSpec>;

// ---- the stored format ----

export const CONFIG_VERSION = 1;

/**
 * Any widget as stored and as the rules here handle it: `{ id, type, columns, settings }` with
 * settings as plain strings. The product's typed widgets (widgets/types.ts: `Widget<"ladungen">`,
 * settings bound to the type) are all assignable to it. `settings` holds only what differs from
 * the type's defaults.
 */
export type StoredWidget = typeof StoredWidget.Type;

/** a widget's settings complete: every key present (its choices filled up with the defaults) */
/** the least a widget has, typed or not: what definitions and SettingsOf are written against */
export type WidgetShape = { readonly type: string; readonly settings: object };

export type SettingsOf<W extends WidgetShape> = Required<W["settings"]>;

export const StoredWidget = Schema.Struct({
  /** the instance's id, unique in its configuration */
  id: Schema.String,
  /** the widget type (catalog id) */
  type: Schema.String,
  /** its width on the 12-column grid */
  columns: Schema.Number,
  /** the values the user set; a setting missing here has its default */
  settings: Schema.Record(Schema.String, Schema.String),
});

export const DashboardConfig = Schema.Struct({
  version: Schema.Literal(CONFIG_VERSION),
  widgets: Schema.Array(StoredWidget),
});
export type DashboardConfig = typeof DashboardConfig.Type;

/** the /dashboard (v1) format: a bare list, one instance per type, widths from a fixed set */
const LegacyLayout = Schema.Array(
  Schema.Struct({
    widget: Schema.String,
    size: Schema.Number,
    settings: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  }),
);

export class UnreadableConfig extends Data.TaggedError("UnreadableConfig")<{ readonly cause: unknown }> {}

/**
 * A stored configuration in any format this code knows, as the current format. Only the shape
 * is checked here; `repair` then fits it to the current catalog.
 */
export const migrate = (stored: unknown): Effect.Effect<DashboardConfig, UnreadableConfig> =>
  Schema.decodeUnknownEffect(Schema.Union([DashboardConfig, LegacyLayout]))(stored).pipe(
    Effect.map((decoded): DashboardConfig =>
      "version" in decoded
        ? decoded
        : {
            version: CONFIG_VERSION,
            // v1 had one instance per type: the type is a unique id
            widgets: decoded.map((p) => ({ id: p.widget, type: p.widget, columns: p.size, settings: p.settings ?? {} })),
          },
    ),
    Effect.mapError((cause) => new UnreadableConfig({ cause })),
  );

// ---- errors: why a change is refused ----

export class UnknownWidgetType extends Data.TaggedError("UnknownWidgetType")<{ readonly type: string }> {}
export class WidgetNotFound extends Data.TaggedError("WidgetNotFound")<{ readonly id: string }> {}
export class DuplicateWidgetId extends Data.TaggedError("DuplicateWidgetId")<{ readonly id: string }> {}

export class ColumnsNotAllowed extends Data.TaggedError("ColumnsNotAllowed")<{
  readonly id: string;
  readonly columns: number;
  readonly min: number;
  readonly max: number;
}> {}

export class SettingNotAllowed extends Data.TaggedError("SettingNotAllowed")<{
  readonly id: string;
  readonly key: string;
  readonly value: string;
}> {}

export type ConfigError = UnknownWidgetType | WidgetNotFound | DuplicateWidgetId | ColumnsNotAllowed | SettingNotAllowed;

// ---- reading ----

/** a widget's settings with the defaults filled in (stored values the type no longer allows: the default) */
export const settingsOf = (spec: WidgetSpec, widget: StoredWidget): Readonly<Record<string, string>> =>
  Object.fromEntries(
    Object.entries(spec.settings).flatMap(([key, allowed]) => {
      const value = widget.settings[key];
      const chosen = value !== undefined && allowed.includes(value) ? value : allowed[0];
      return chosen === undefined ? [] : [[key, chosen]];
    }),
  );

const clampColumns = (spec: WidgetSpec, columns: number) =>
  Number.isFinite(columns) ? Math.min(Math.max(Math.round(columns), spec.columns.min), spec.columns.max) : spec.columns.default;

/**
 * A stored configuration as the current catalog allows it: widgets of unknown types and
 * repeated ids dropped, widths moved into the type's range, settings it no longer has (or
 * values it no longer allows) dropped. Never fails: a user always gets a page.
 */
export const repair = (specs: Specs, config: DashboardConfig): DashboardConfig => {
  const seen = new Set<string>();
  const widgets = config.widgets.flatMap((w) => {
    const spec = specs.get(w.type);
    if (!spec || seen.has(w.id)) return [];
    seen.add(w.id);
    const settings = Object.fromEntries(Object.entries(w.settings).filter(([key, value]) => spec.settings[key]?.includes(value)));
    return [{ id: w.id, type: w.type, columns: clampColumns(spec, w.columns), settings }];
  });
  return { version: CONFIG_VERSION, widgets };
};

// ---- writing ----

const specOf = (specs: Specs, type: string) => {
  const spec = specs.get(type);
  return spec ? Effect.succeed(spec) : Effect.fail(new UnknownWidgetType({ type }));
};

const checkColumns = (spec: WidgetSpec, id: string, columns: number) =>
  Number.isInteger(columns) && columns >= spec.columns.min && columns <= spec.columns.max && columns <= MAX_COLUMNS
    ? Effect.void
    : Effect.fail(new ColumnsNotAllowed({ id, columns, min: spec.columns.min, max: spec.columns.max }));

/** a whole configuration as a client sends it (e.g. the editor's draft): accepted only if every widget is valid */
export const validate = (specs: Specs, config: DashboardConfig): Effect.Effect<DashboardConfig, ConfigError> =>
  Effect.gen(function* () {
    const seen = new Set<string>();
    for (const w of config.widgets) {
      const spec = yield* specOf(specs, w.type);
      if (seen.has(w.id)) return yield* Effect.fail(new DuplicateWidgetId({ id: w.id }));
      seen.add(w.id);
      yield* checkColumns(spec, w.id, w.columns);
      for (const [key, value] of Object.entries(w.settings)) {
        if (!spec.settings[key]?.includes(value)) return yield* Effect.fail(new SettingNotAllowed({ id: w.id, key, value }));
      }
    }
    return config;
  });

// ---- changes (each returns the new configuration, or why it is refused) ----

const indexOf = (config: DashboardConfig, id: string) => {
  const index = config.widgets.findIndex((w) => w.id === id);
  return index === -1 ? Effect.fail(new WidgetNotFound({ id })) : Effect.succeed(index);
};

/** an index from a form: whole, inside 0…length (not a number: the end) */
const clampIndex = (index: number, length: number) =>
  Math.min(Math.max(0, Number.isFinite(index) ? Math.trunc(index) : length), length);

const withWidgets = (config: DashboardConfig, widgets: ReadonlyArray<StoredWidget>): DashboardConfig => ({ ...config, widgets });

const insertAt = <A>(items: ReadonlyArray<A>, index: number, item: A) => [...items.slice(0, index), item, ...items.slice(index)];

/** a new instance of `type` at `index` (default: the end), at the type's default width; `id` is the caller's (a fresh one) */
export const addWidget = (specs: Specs, config: DashboardConfig, add: { readonly type: string; readonly id: string; readonly index?: number }) =>
  Effect.gen(function* () {
    const spec = yield* specOf(specs, add.type);
    if (config.widgets.some((w) => w.id === add.id)) return yield* Effect.fail(new DuplicateWidgetId({ id: add.id }));
    const widget: StoredWidget = { id: add.id, type: add.type, columns: spec.columns.default, settings: {} };
    return withWidgets(config, insertAt(config.widgets, clampIndex(add.index ?? Infinity, config.widgets.length), widget));
  });

/** move a widget so that it ends up at `index` (counted in the result) */
export const moveWidget = (config: DashboardConfig, id: string, index: number) =>
  Effect.gen(function* () {
    const from = yield* indexOf(config, id);
    const rest = config.widgets.filter((_, i) => i !== from);
    return withWidgets(config, insertAt(rest, clampIndex(index, rest.length), config.widgets[from]!));
  });

export const resizeWidget = (specs: Specs, config: DashboardConfig, id: string, columns: number) =>
  Effect.gen(function* () {
    const index = yield* indexOf(config, id);
    const widget = config.widgets[index]!;
    yield* checkColumns(yield* specOf(specs, widget.type), id, columns);
    return withWidgets(
      config,
      config.widgets.map((w, i) => (i === index ? { ...w, columns } : w)),
    );
  });

export const removeWidget = (config: DashboardConfig, id: string) =>
  Effect.gen(function* () {
    yield* indexOf(config, id);
    return withWidgets(
      config,
      config.widgets.filter((w) => w.id !== id),
    );
  });

/**
 * Set one setting to an allowed value. Only choices are stored: setting a widget back to the
 * type's default removes the key, so a default the catalog changes later reaches everyone who
 * never chose otherwise.
 */
export const configureWidget = (specs: Specs, config: DashboardConfig, id: string, key: string, value: string) =>
  Effect.gen(function* () {
    const index = yield* indexOf(config, id);
    const widget = config.widgets[index]!;
    const spec = yield* specOf(specs, widget.type);
    const allowed = spec.settings[key];
    if (!allowed?.includes(value)) return yield* Effect.fail(new SettingNotAllowed({ id, key, value }));
    const { [key]: _previous, ...rest } = widget.settings;
    const settings = value === allowed[0] ? rest : { ...rest, [key]: value };
    return withWidgets(
      config,
      config.widgets.map((w, i) => (i === index ? { ...w, settings } : w)),
    );
  });

// ---- what the dashboard shows for a moment ----

/** settings shown without being stored, by widget id (e.g. from the page's URL) */
export type Overrides = ReadonlyMap<string, Readonly<Record<string, string>>>;

/**
 * The configuration as the dashboard shows it with temporary settings on top. Overrides of
 * unknown widgets, settings a widget does not have, values it does not allow and values equal
 * to the stored ones are dropped: `overrides` in the result is what is really different (the
 * page's URL is built from it). Nothing here is stored.
 */
export const applyOverrides = (
  specs: Specs,
  config: DashboardConfig,
  overrides: Overrides,
): { readonly config: DashboardConfig; readonly overrides: Overrides } => {
  const kept = new Map<string, Readonly<Record<string, string>>>();
  const widgets = config.widgets.map((w) => {
    const spec = specs.get(w.type);
    const asked = overrides.get(w.id);
    if (!spec || !asked) return w;
    const saved = settingsOf(spec, w);
    const different = Object.fromEntries(
      Object.entries(asked).filter(([key, value]) => spec.settings[key]?.includes(value) && saved[key] !== value),
    );
    if (Object.keys(different).length === 0) return w;
    kept.set(w.id, different);
    return { ...w, settings: { ...w.settings, ...different } };
  });
  return { config: withWidgets(config, widgets), overrides: kept };
};

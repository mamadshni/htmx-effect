/**
 * The dashboard configuration v3: what is stored per user, and the rules for changing it
 * (docs/dashboard-roadmap/v3 Config model.md).
 *
 *   { widgets: [
 *       { id: "w-3f9a", href: "/dashboard-v3/widgets/kpi-gesamtkosten", position: { x: 1, y: 1 }, size: { columns: 3, rows: 2 } },
 *       { id: "w-81c2", href: "/dashboard-v3/widgets/ladungen?mode=dc", position: { x: 4, y: 1 }, size: { columns: 6, rows: 4 } } ] }
 *
 * The array's order is the page order. A widget is its id, its href (what it shows), its
 * position and its size, both on the wide grid (12 columns; x, y are 1-based grid lines like
 * CSS grid's; the size is always one of grid.ts's). Position and size belong to the dashboard,
 * not to the route: a widget route only draws itself into whatever box its iframe has. A new
 * widget gets its route's default size; the user does not change it.
 *
 * For now the ORDER decides: the editor moves widgets in the order, and `arrange` writes each
 * one's position as CSS grid places it (grid.ts `place`, first free spot in order); the page
 * itself lets CSS grid place them. The positions are stored so that a later editor on a real
 * grid (free x/y, drag onto cells) has them; until then they are always derived, also when
 * reading (`repair`). There is no `version`: the product keeps the
 * config's history as events (event sourcing), which is where a format change is handled.
 *
 * Read leniently (`repair`: the routes change over time), written strictly (`validate`: a
 * client must not store what the rules refuse). Like href.ts, this knows nothing about which
 * widgets exist: it gets their specs passed in.
 */

import { Data, Effect, Schema } from "effect";
import { GRID, place, rowsOf, SIZES, type Size, sizeOfBox, spanOn } from "./grid.js";
import { defaultsOf, isProblem, type ParamValues, readHref, type ReadHref, type RouteSpec, type Specs, buildHref } from "./href.js";

// ---- the stored format ----

/** ids end up in element ids, selectors and the editor's operations: lower-case letters, digits and "-" */
export const ID = /^[a-z0-9-]{1,40}$/;

const Id = Schema.String.pipe(Schema.check(Schema.isPattern(ID)));
const Count = Schema.Int.pipe(Schema.check(Schema.isGreaterThanOrEqualTo(1)));

/** where a widget is on the wide grid: column x, row y (1-based) */
export const Position = Schema.Struct({ x: Count, y: Count });
export type Position = typeof Position.Type;

/** a widget's box on the wide grid: columns of 12 × rows (one of the sizes in grid.ts) */
export const Box = Schema.Struct({ columns: Count, rows: Count });
export type Box = typeof Box.Type;

export const StoredWidget = Schema.Struct({
  /** this widget on this page, unique in its configuration */
  id: Id,
  /** its route and its non-default settings */
  href: Schema.String,
  position: Position,
  size: Box,
});
export type StoredWidget = typeof StoredWidget.Type;

/** the whole document: only `widgets` (order = page order) */
export const DashboardConfig = Schema.Struct({
  widgets: Schema.Array(StoredWidget),
});
export type DashboardConfig = typeof DashboardConfig.Type;

/**
 * A stored document as it is read: the same shape, but position and size are anything (and may
 * be missing), so one widget with a box we don't have does not make the whole document
 * unreadable; `repair` gives it its route's default size and places everything again.
 */
const StoredDocument = Schema.Struct({
  widgets: Schema.Array(
    Schema.Struct({ id: Id, href: Schema.String, position: Schema.optionalKey(Schema.Unknown), size: Schema.optionalKey(Schema.Unknown) }),
  ),
});
export type StoredDocument = typeof StoredDocument.Type;

export class UnreadableConfig extends Data.TaggedError("UnreadableConfig")<{ readonly cause: unknown }> {}

/** a stored document read (only its shape: `repair` then fits it to the routes and sizes) */
export const decode = (stored: unknown): Effect.Effect<StoredDocument, UnreadableConfig> =>
  Schema.decodeUnknownEffect(StoredDocument)(stored).pipe(Effect.mapError((cause) => new UnreadableConfig({ cause })));

/** what the editor's form sends: the widgets in page order, each with its size by name */
export const Draft = Schema.Struct({
  widgets: Schema.Array(Schema.Struct({ id: Id, href: Schema.String, size: Schema.Literals(Object.keys(SIZES) as Array<Size>) })),
});
export type Draft = typeof Draft.Type;
type DraftWidget = Draft["widgets"][number];

// ---- sizes ----

/** a size's box on the wide grid */
export const boxOf = (size: Size): Box => ({ columns: spanOn(size, GRID.wide), rows: rowsOf(size) });

/** the size of a stored box (always one of ours once repaired or validated) */
export const sizeOf = (box: Box): Size => sizeOfBox(box.columns, box.rows) ?? "m";

const isBox = Schema.is(Box);

/** widgets in their order, each with its position as CSS grid places it (the first free spot) */
export const arrange = (widgets: ReadonlyArray<DraftWidget>): DashboardConfig => {
  const cells = place(
    widgets.map((w) => w.size),
    GRID.wide,
  );
  return {
    widgets: widgets.map((w, i) => ({
      id: w.id,
      href: w.href,
      position: { x: cells[i]!.column, y: cells[i]!.row },
      size: boxOf(w.size),
    })),
  };
};

/** the configuration as the editor works on it: in order, sizes by name */
const draftOf = (config: DashboardConfig): ReadonlyArray<DraftWidget> =>
  config.widgets.map((w) => ({ id: w.id, href: w.href, size: sizeOf(w.size) }));

// ---- errors: why a change is refused ----

export class UnknownWidget extends Data.TaggedError("UnknownWidget")<{ readonly href: string }> {}
export class WidgetNotFound extends Data.TaggedError("WidgetNotFound")<{ readonly id: string }> {}
export class DuplicateWidgetId extends Data.TaggedError("DuplicateWidgetId")<{ readonly id: string }> {}
export class ParamNotAllowed extends Data.TaggedError("ParamNotAllowed")<{
  readonly id: string;
  readonly key: string;
  readonly value: string;
}> {}

export type ConfigError = UnknownWidget | WidgetNotFound | DuplicateWidgetId | ParamNotAllowed;

// ---- reading ----

/** a widget as the page draws it: its route, every param's value, its href rebuilt, its size */
export interface ResolvedWidget extends ReadHref {
  readonly id: string;
  readonly size: Size;
}

/** a stored widget resolved leniently; an href that is not ours or names no route: nothing */
export const resolve = (specs: Specs, widget: StoredWidget): ResolvedWidget | undefined => {
  const read = readHref(specs, widget.href, "lenient");
  return isProblem(read) ? undefined : { id: widget.id, size: sizeOf(widget.size), ...read };
};

/**
 * A stored configuration as the current routes allow it: widgets whose href is not ours or
 * names no route and repeated ids dropped, params dropped or set back to the default where
 * the route no longer has them, a box we don't have (or none) set to the route's default size;
 * then all placed again in their order (the stored positions are derived for now). Never
 * fails: a user always gets a page.
 */
export const repair = (specs: Specs, config: StoredDocument): DashboardConfig => {
  const seen = new Set<string>();
  const widgets = config.widgets.flatMap((w) => {
    const read = readHref(specs, w.href, "lenient");
    if (isProblem(read) || seen.has(w.id)) return [];
    seen.add(w.id);
    const size = (isBox(w.size) && sizeOfBox(w.size.columns, w.size.rows)) || read.spec.defaultSize;
    return [{ id: w.id, href: read.href, size }];
  });
  return arrange(widgets);
};

// ---- writing ----

const strict = (specs: Specs, widget: { readonly id: string; readonly href: string }) => {
  const read = readHref(specs, widget.href, "strict");
  if (!isProblem(read)) return Effect.succeed(read);
  switch (read._tag) {
    case "InvalidHref":
    case "UnknownRoute":
      return Effect.fail(new UnknownWidget({ href: widget.href }));
    case "UnknownParam":
      return Effect.fail(new ParamNotAllowed({ id: widget.id, key: read.key, value: "" }));
    case "ParamNotAllowed":
      return Effect.fail(new ParamNotAllowed({ id: widget.id, key: read.key, value: read.value }));
  }
};

/**
 * A draft as a client sends it (the editor's form): accepted only if every widget is valid, then
 * placed in its order. Hrefs come back rebuilt (a default given explicitly is dropped), sizes as
 * boxes. A client never sends positions.
 */
export const validate = (specs: Specs, draft: Draft): Effect.Effect<DashboardConfig, ConfigError> =>
  Effect.gen(function* () {
    const seen = new Set<string>();
    const widgets: Array<DraftWidget> = [];
    for (const w of draft.widgets) {
      const read = yield* strict(specs, w);
      if (seen.has(w.id)) return yield* Effect.fail(new DuplicateWidgetId({ id: w.id }));
      seen.add(w.id);
      widgets.push({ id: w.id, href: read.href, size: w.size });
    }
    return arrange(widgets);
  });

// ---- changes (each returns the new configuration, or why it is refused) ----

const indexOf = (config: DashboardConfig, id: string) => {
  const index = config.widgets.findIndex((w) => w.id === id);
  return index === -1 ? Effect.fail(new WidgetNotFound({ id })) : Effect.succeed(index);
};

/** an index from a form: whole, inside 0…length (not a number: the end) */
const clampIndex = (index: number, length: number) =>
  Math.min(Math.max(0, Number.isFinite(index) ? Math.trunc(index) : length), length);

const insertAt = <A>(items: ReadonlyArray<A>, index: number, item: A) => [...items.slice(0, index), item, ...items.slice(index)];

/**
 * A new widget of the route `spec` with its default settings and its default size at `index`
 * (default: the end); `id` is the caller's (a fresh one).
 */
export const addWidget = (config: DashboardConfig, add: { readonly spec: RouteSpec; readonly id: string; readonly index?: number }) =>
  Effect.gen(function* () {
    if (config.widgets.some((w) => w.id === add.id)) return yield* Effect.fail(new DuplicateWidgetId({ id: add.id }));
    const widget: DraftWidget = { id: add.id, href: buildHref(add.spec, defaultsOf(add.spec)), size: add.spec.defaultSize };
    const widgets = draftOf(config);
    return arrange(insertAt(widgets, clampIndex(add.index ?? Infinity, widgets.length), widget));
  });

/** move a widget so that it ends up at `index` (counted in the result) */
export const moveWidget = (config: DashboardConfig, id: string, index: number) =>
  Effect.gen(function* () {
    const from = yield* indexOf(config, id);
    const widgets = draftOf(config);
    const rest = widgets.filter((_, i) => i !== from);
    return arrange(insertAt(rest, clampIndex(index, rest.length), widgets[from]!));
  });

export const removeWidget = (config: DashboardConfig, id: string) =>
  Effect.gen(function* () {
    yield* indexOf(config, id);
    return arrange(draftOf(config).filter((w) => w.id !== id));
  });

/**
 * Set one param of a widget to an allowed value: its href is rebuilt, its position and size kept. Only choices are stored:
 * the default removes the param from the href, so a default changed later reaches everyone who
 * never chose otherwise.
 */
export const setParam = (specs: Specs, config: DashboardConfig, id: string, key: string, value: string) =>
  Effect.gen(function* () {
    const index = yield* indexOf(config, id);
    const widget = config.widgets[index]!;
    const read = yield* strict(specs, widget);
    if (!read.spec.params[key]?.includes(value)) return yield* Effect.fail(new ParamNotAllowed({ id, key, value }));
    const values: ParamValues = { ...read.values, [key]: value };
    const href = buildHref(read.spec, values);
    return { widgets: config.widgets.map((w, i) => (i === index ? { ...w, href } : w)) };
  });

/**
 * Dashboard layout rules, independent of which widgets exist (the catalog is passed in).
 *
 * A layout is an ordered list of widgets, each with a width in columns of a 12-column grid.
 * No positions are stored: the browser places the widgets with plain CSS grid in this order,
 * so a widget that does not fit the rest of a row starts the next one, and every row is as
 * tall as its tallest widget. At 64rem and below (phones, tablets) the same order is shown on
 * 2 columns, each widget with the narrow span its type defines (dashboard.css).
 *
 * Changes are Effects that fail with a tagged error saying why they are refused.
 */

import { Data, Effect, Schema } from "effect";
import { COLUMNS, positionsOf } from "./positions.js";

export { COLUMNS };

/** the widths a widget can have: a quarter, a third, a half, two thirds, the full row */
export const SIZES = [3, 4, 6, 8, 12] as const;
export type Size = (typeof SIZES)[number];

export const isSize = (value: number): value is Size => (SIZES as ReadonlyArray<number>).includes(value);

/** "Drittel": a width's name in menus */
export const sizeName: Record<Size, string> = {
  3: "Viertel",
  4: "Drittel",
  6: "Hälfte",
  8: "Zwei Drittel",
  12: "Volle Breite",
};

/** "ein Drittel der Breite": a width in a sentence ("… nimmt jetzt ein Drittel der Breite ein") */
export const sizeShare: Record<Size, string> = {
  3: "ein Viertel der Breite",
  4: "ein Drittel der Breite",
  6: "die halbe Breite",
  8: "zwei Drittel der Breite",
  12: "die volle Breite",
};

/** what the rules need to know about a widget type */
export interface WidgetSpec {
  readonly id: string;
  readonly title: string;
  /** the widths it may have, and the one it gets when added */
  readonly sizes: ReadonlyArray<Size>;
  readonly defaultSize: Size;
  /** what a user can set on it (e.g. period, variant) and the values allowed; the first is the default */
  readonly settings: Readonly<Record<string, ReadonlyArray<string>>>;
}

export type Catalog = ReadonlyMap<string, WidgetSpec>;

export const Placement = Schema.Struct({
  widget: Schema.String,
  size: Schema.Literals(SIZES),
  /** the values set by the user; a setting not here has its default */
  settings: Schema.optional(Schema.Record(Schema.String, Schema.String)),
});
export type Placement = typeof Placement.Type;

/** the stored form: what a database row would hold as JSON */
export const Layout = Schema.Array(Placement);
export type Layout = typeof Layout.Type;

export class UnknownWidget extends Data.TaggedError("UnknownWidget")<{ readonly widget: string }> {}
export class NotOnDashboard extends Data.TaggedError("NotOnDashboard")<{ readonly widget: string }> {}
export class AlreadyOnDashboard extends Data.TaggedError("AlreadyOnDashboard")<{ readonly widget: string }> {}
export class SizeNotAllowed extends Data.TaggedError("SizeNotAllowed")<{ readonly widget: string; readonly size: number }> {}

export class SettingNotAllowed extends Data.TaggedError("SettingNotAllowed")<{
  readonly widget: string;
  readonly key: string;
  readonly value: string;
}> {}

export type LayoutError = UnknownWidget | NotOnDashboard | AlreadyOnDashboard | SizeNotAllowed | SettingNotAllowed;

const specOf = (catalog: Catalog, widget: string) => {
  const spec = catalog.get(widget);
  return spec ? Effect.succeed(spec) : Effect.fail(new UnknownWidget({ widget }));
};

const indexIn = (layout: Layout, widget: string) => {
  const index = layout.findIndex((p) => p.widget === widget);
  return index === -1 ? Effect.fail(new NotOnDashboard({ widget })) : Effect.succeed(index);
};

/** an index from a form or a drop: whole, and inside 0…length */
const clampIndex = (index: number, length: number) =>
  Math.min(Math.max(0, Number.isFinite(index) ? Math.trunc(index) : length), length);

const insertAt = <A>(items: ReadonlyArray<A>, index: number, item: A) => [
  ...items.slice(0, index),
  item,
  ...items.slice(index),
];

/** add a widget at `index` (default: the end), at its default width */
export const add = (catalog: Catalog, layout: Layout, widget: string, index = layout.length) =>
  Effect.gen(function* () {
    const spec = yield* specOf(catalog, widget);
    if (layout.some((p) => p.widget === widget)) return yield* Effect.fail(new AlreadyOnDashboard({ widget }));
    return insertAt(layout, clampIndex(index, layout.length), { widget, size: spec.defaultSize });
  });

/** move a widget so that it ends up at `index` (counted in the result) */
export const move = (layout: Layout, widget: string, index: number) =>
  Effect.gen(function* () {
    const from = yield* indexIn(layout, widget);
    const rest = layout.filter((_, i) => i !== from);
    return insertAt(rest, clampIndex(index, rest.length), layout[from]!);
  });

export const resize = (catalog: Catalog, layout: Layout, widget: string, size: number) =>
  Effect.gen(function* () {
    const spec = yield* specOf(catalog, widget);
    const index = yield* indexIn(layout, widget);
    if (!isSize(size) || !spec.sizes.includes(size)) return yield* Effect.fail(new SizeNotAllowed({ widget, size }));
    return layout.map((p, i) => (i === index ? { ...p, size } : p));
  });

/** set one of a widget's settings to an allowed value */
export const configure = (catalog: Catalog, layout: Layout, widget: string, key: string, value: string) =>
  Effect.gen(function* () {
    const spec = yield* specOf(catalog, widget);
    const index = yield* indexIn(layout, widget);
    if (!spec.settings[key]?.includes(value)) return yield* Effect.fail(new SettingNotAllowed({ widget, key, value }));
    return layout.map((p, i) => (i === index ? { ...p, settings: { ...p.settings, [key]: value } } : p));
  });

/** a setting's value: the one set, if still allowed, else the default (undefined: no such setting) */
export const settingOf = (spec: WidgetSpec, placement: Placement, key: string): string | undefined => {
  const allowed = spec.settings[key];
  const value = placement.settings?.[key];
  return value !== undefined && allowed?.includes(value) ? value : allowed?.[0];
};

export const remove = (layout: Layout, widget: string) =>
  Effect.gen(function* () {
    yield* indexIn(layout, widget);
    return layout.filter((p) => p.widget !== widget);
  });

/**
 * A stored layout as the current catalog allows it: unknown and repeated widgets dropped, a
 * width the widget no longer allows replaced by its default, settings it no longer has (or
 * values it no longer allows) dropped. Stored layouts outlive catalog changes, so they are
 * read back through this.
 */
export const sanitize = (catalog: Catalog, layout: Layout): Layout => {
  const seen = new Set<string>();
  return layout.flatMap((p) => {
    const spec = catalog.get(p.widget);
    if (!spec || seen.has(p.widget)) return [];
    seen.add(p.widget);
    const size = spec.sizes.includes(p.size) ? p.size : spec.defaultSize;
    const settings = Object.fromEntries(
      Object.entries(p.settings ?? {}).filter(([key, value]) => spec.settings[key]?.includes(value)),
    );
    return [Object.keys(settings).length > 0 ? { widget: p.widget, size, settings } : { widget: p.widget, size }];
  });
};

/** the row (1-based) each widget lands in on the 12-column grid (positions.ts) */
export const rowsOf = (layout: Layout): ReadonlyArray<number> => positionsOf(layout.map((p) => p.size)).map((p) => p.row);

/** the columns left empty at the end of the last row (where a new widget would still fit) */
export const freeInLastRow = (layout: Layout) => {
  const rows = rowsOf(layout);
  const last = rows.at(-1);
  if (last === undefined) return COLUMNS;
  return COLUMNS - layout.reduce((sum, p, i) => sum + (rows[i] === last ? p.size : 0), 0);
};

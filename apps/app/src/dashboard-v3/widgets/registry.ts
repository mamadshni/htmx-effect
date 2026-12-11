/**
 * What a widget is in v3: a route (docs/dashboard-roadmap/v3 Widgets as routes.md).
 *
 * Each widget is declared once, in catalog.tsx: its name (the last part of its path), title,
 * description, category, its one fixed size, its params and how it draws itself. A param is a
 * query param of the route: the options it allows (the first is the default) and their labels.
 * From the same declaration come
 *
 * - the route's query Schema (`querySchema`): `Schema.Literals(options)` with the first option
 *   as decoding default, so a missing param decodes to the default and the stored hrefs stay
 *   sparse. The widget route decodes its own request with it.
 * - the spec the pure rules check stored hrefs against (core/href.ts).
 * - the editor's settings form: one select per param.
 *
 * Adding a widget = one entry in catalog.tsx; the grid, store and editor need no change.
 * First version: every param is a pick-one list.
 */

import { Effect, Schema } from "effect";
import type { Size } from "../core/grid.js";
import type { RouteSpec, Specs } from "../core/href.js";

// ---- params ----

export type Options = readonly [string, ...Array<string>];

export interface Param<O extends Options = Options> {
  /** "Zeitraum": the control's label */
  readonly label: string;
  /** every allowed value; the first is the default */
  readonly options: O;
  readonly labels: Readonly<Record<O[number], string>>;
  /** the query param: one of the options, the first when it is missing */
  readonly schema: Schema.withDecodingDefaultKey<Schema.Literals<O>>;
}

/** a pick-one query param */
export const param = <const O extends Options>(label: string, options: O, labels: Readonly<Record<O[number], string>>): Param<O> => ({
  label,
  options,
  labels,
  schema: Schema.Literals(options).pipe(Schema.withDecodingDefaultKey(Effect.succeed(options[0]))),
});

/** `any`: any option list; each widget keeps its own literal types (defineWidget) */
export type Params = { readonly [key: string]: Param<any> };

/** every param with its value, as `render` gets it */
export type ValuesOf<P extends Params> = { readonly [K in keyof P]: P[K]["options"][number] };

/** the route's query: every param decoded, defaults filled in, other query params ignored */
export const querySchema = <P extends Params>(params: P) =>
  Schema.Struct(Object.fromEntries(Object.entries(params).map(([key, p]) => [key, p.schema])) as { readonly [K in keyof P]: P[K]["schema"] });

// ---- widgets ----

/** how a widget shows its data (also its thumbnail in the editor) */
export type Kind = "kpi" | "bars" | "donut" | "status" | "table";

export interface Category {
  readonly id: string;
  readonly label: string;
}

export interface WidgetRoute<R, P extends Params = Params> {
  /** the last part of its path: `/dashboard-v3/widgets/<name>`; [a-z0-9-] */
  readonly name: string;
  readonly title: string;
  /** what it shows: the editor's drawer and search */
  readonly description: string;
  readonly category: string;
  readonly kind: Kind;
  /**
   * the size a new widget of it gets on a dashboard; stored per widget from then on. The route
   * itself never sees it: it draws into whatever box its iframe has.
   */
  readonly defaultSize: Size;
  /** shown instead of a select for widgets without params: "Jetzt", "Neueste zuerst" */
  readonly timeLabel?: string;
  readonly params: P;
  /**
   * its content for these values. A method, not a function property, so a widget of any params
   * fits `WidgetRoute<R>` in the registry.
   */
  render(values: ValuesOf<P>): Effect.Effect<JSX.Node, never, R>;
}

/** keeps a widget's option lists as literal types, so `render` gets exactly its values */
export const defineWidget =
  <R>() =>
  <const P extends Params>(widget: WidgetRoute<R, P>): WidgetRoute<R, P> =>
    widget;

export interface Registry<R> {
  readonly categories: ReadonlyArray<Category>;
  /** in catalog order (the drawer's order within a category) */
  readonly widgets: ReadonlyArray<WidgetRoute<R>>;
  readonly pathOf: (widget: WidgetRoute<R>) => `/${string}`;
  readonly byPath: (path: string) => WidgetRoute<R> | undefined;
  readonly byName: (name: string) => WidgetRoute<R> | undefined;
  /** what the rules check hrefs against, by path */
  readonly specs: Specs;
}

const NAME = /^[a-z0-9-]{1,40}$/;

/** the widgets served under `base` (`<base>/<name>`) */
export const makeRegistry = <R>(base: `/${string}`, categories: ReadonlyArray<Category>, widgets: ReadonlyArray<WidgetRoute<R>>): Registry<R> => {
  const pathOf = (w: WidgetRoute<R>): `/${string}` => `${base}/${w.name}`;
  const byName = new Map(widgets.map((w) => [w.name, w]));
  if (byName.size !== widgets.length) throw new Error("widget registry: a name is used twice");
  for (const w of widgets) {
    if (!NAME.test(w.name)) throw new Error(`widget registry: invalid name ${w.name}`);
    if (!categories.some((c) => c.id === w.category)) throw new Error(`widget registry: ${w.name} has an unknown category`);
  }
  const spec = (w: WidgetRoute<R>): RouteSpec => ({
    path: pathOf(w),
    defaultSize: w.defaultSize,
    params: Object.fromEntries(Object.entries(w.params).map(([key, p]) => [key, p.options])),
  });
  return {
    categories,
    widgets,
    pathOf,
    byPath: (path) => (path.startsWith(`${base}/`) ? byName.get(path.slice(base.length + 1)) : undefined),
    byName: (name) => byName.get(name),
    specs: new Map(widgets.map((w) => [pathOf(w), spec(w)])),
  };
};

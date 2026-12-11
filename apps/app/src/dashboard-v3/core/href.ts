/**
 * A widget's href: the widget route (the pathname) and its settings (the query), e.g.
 *
 *   /dashboard-v3/widgets/ladungen?period=vorjahr&mode=dc
 *
 * An href is stored per user, so it is data from outside: it is never put into a page as it
 * was stored. It is parsed, its pathname looked up among the widget routes, its query checked
 * against the route's params, and a new href is built from what passed (docs/dashboard-roadmap/
 * v3 Widgets as routes.md). The rebuilt href holds only params that differ from the defaults,
 * in the route's order, so equal settings always give the same href.
 *
 * Pure: it gets the routes' specs passed in and knows nothing about Schema or HTTP, so it can
 * move to the product's backend unchanged.
 */

import type { Size } from "./grid.js";

/** what the rules need to know about a widget route */
export interface RouteSpec {
  /** "/dashboard-v3/widgets/ladungen" */
  readonly path: string;
  /** the size a new widget of this route gets on a dashboard (then stored per widget; the route never sees it) */
  readonly defaultSize: Size;
  /** param → all its options, the first is the default (first version: pick one) */
  readonly params: Readonly<Record<string, ReadonlyArray<string>>>;
}

/** by path */
export type Specs = ReadonlyMap<string, RouteSpec>;

/** a value every param has: what is shown when nothing is stored */
export type ParamValues = Readonly<Record<string, string>>;

/** only for parsing: an href must stay on our own origin */
const BASE = "http://widget.invalid";

/** the most an href may be long: it is user data, stored per widget */
export const MAX_HREF = 500;

export interface ParsedHref {
  readonly path: string;
  readonly query: URLSearchParams;
}

/**
 * The path and query of an href that points to our own origin, else nothing: no scheme
 * (`javascript:`, `https:`), no `//host`, no backslash tricks, nothing too long.
 */
export const parseHref = (href: string): ParsedHref | undefined => {
  if (href.length > MAX_HREF || !href.startsWith("/") || href.startsWith("//") || href.includes("\\")) return undefined;
  let url: URL;
  try {
    url = new URL(href, BASE);
  } catch {
    return undefined;
  }
  return url.origin === BASE ? { path: url.pathname, query: url.searchParams } : undefined;
};

/** the defaults of every param */
export const defaultsOf = (spec: RouteSpec): ParamValues =>
  Object.fromEntries(Object.entries(spec.params).flatMap(([key, options]) => (options[0] === undefined ? [] : [[key, options[0]]])));

/** the href for these values: the path and only what differs from the defaults, in the route's order */
export const buildHref = (spec: RouteSpec, values: ParamValues): string => {
  const query = new URLSearchParams();
  for (const [key, options] of Object.entries(spec.params)) {
    const value = values[key];
    if (value !== undefined && value !== options[0] && options.includes(value)) query.set(key, value);
  }
  return query.size > 0 ? `${spec.path}?${query}` : spec.path;
};

export type HrefProblem =
  | { readonly _tag: "InvalidHref" }
  | { readonly _tag: "UnknownRoute"; readonly path: string }
  | { readonly _tag: "UnknownParam"; readonly key: string }
  | { readonly _tag: "ParamNotAllowed"; readonly key: string; readonly value: string };

export interface ReadHref {
  readonly spec: RouteSpec;
  /** every param with its value (defaults filled in) */
  readonly values: ParamValues;
  /** the href rebuilt from them */
  readonly href: string;
}

/**
 * An href checked against the routes.
 *
 * - `lenient` (reading what is stored: the routes change over time): an unknown param is
 *   dropped, a value the param does not allow (any more) gets the default. Only an href that
 *   is not ours or names no route fails.
 * - `strict` (saving): any of those is a problem, and a param given twice too.
 */
export const readHref = (specs: Specs, href: string, mode: "lenient" | "strict"): ReadHref | HrefProblem => {
  const parsed = parseHref(href);
  if (!parsed) return { _tag: "InvalidHref" };
  const spec = specs.get(parsed.path);
  if (!spec) return { _tag: "UnknownRoute", path: parsed.path };
  const values: Record<string, string> = { ...defaultsOf(spec) };
  for (const key of new Set(parsed.query.keys())) {
    const options = spec.params[key];
    const given = parsed.query.getAll(key);
    const value = given[0] ?? "";
    if (options === undefined) {
      if (mode === "strict") return { _tag: "UnknownParam", key };
    } else if (given.length > 1 || !options.includes(value)) {
      if (mode === "strict") return { _tag: "ParamNotAllowed", key, value: given.join(",") };
    } else {
      values[key] = value;
    }
  }
  return { spec, values, href: buildHref(spec, values) };
};

export const isProblem = (result: ReadHref | HrefProblem): result is HrefProblem => "_tag" in result;

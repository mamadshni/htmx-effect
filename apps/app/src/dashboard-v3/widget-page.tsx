/**
 * A widget route's own document: what loads inside its iframe on the dashboard, and what a
 * widget's URL shows when opened alone (docs/dashboard-roadmap/v3 Widgets as routes.md).
 *
 *   GET /dashboard-v3/widgets/<name>?<param>=<value>…
 *
 * The query is decoded with the widget's query Schema (widgets/registry.ts): a missing param
 * gets its default, an unknown one is ignored, a value the param does not allow is a 400.
 *
 * Rules for widgets, since they live in an iframe:
 * - simple: no popovers, menus or dialogs (they would be cut off at the iframe's edge); the most
 *   a widget has is a native <select>, whose list the browser draws outside the page.
 * - links open in the whole window (<base target="_top">), e.g. to a detail page later.
 * - a select changes only this iframe's URL (htmx swaps the widget and replaces the iframe's
 *   history entry): a temporary view, never stored, and the page's back button stays the page's.
 * - small: no site navigation; the language is the dashboard's (German); the theme is the
 *   app's one light theme (app.css), so nothing has to be passed yet.
 */

import { Effect, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { toHtml } from "tsx-to-html";
import { assets } from "./assets.js";
import type { DashboardData } from "./widgets/data.js";
import { type Params, querySchema, type ValuesOf, type WidgetRoute } from "./widgets/registry.js";

type Route = WidgetRoute<DashboardData>;

/** the widget's selects: one form, sent as a whole when one of them changes */
const ParamsForm = ({ route, path, values }: { route: Route; path: string; values: Readonly<Record<string, string>> }) => {
  const entries = Object.entries(route.params);
  if (entries.length === 0) return <p class="widget__period">{route.timeLabel ?? ""}</p>;
  return (
    <form
      class="widget__params"
      method="get"
      action={path}
      target="_self"
      hx-get={path}
      hx-trigger="change"
      hx-target="body"
      hx-select="main"
      hx-swap="innerHTML"
      hx-replace-url="true"
    >
      {entries.map(([key, p]) => {
        const id = `param-${key}`;
        return (
          <>
            <label for={id} class="visually-hidden">
              {p.label}
            </label>
            <select id={id} name={key} class="widget__period-select">
              {p.options.map((o: string) => (
                <option value={o} selected={o === values[key]}>
                  {p.labels[o] ?? o}
                </option>
              ))}
            </select>
          </>
        );
      })}
      <noscript>
        <button type="submit" class="widget__period-submit">
          Anzeigen
        </button>
      </noscript>
    </form>
  );
};

export const WidgetDocument = ({
  route,
  path,
  values,
  body,
}: {
  route: Route;
  path: string;
  values: Readonly<Record<string, string>>;
  body: JSX.Node;
}) => (
  <html lang="de">
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <title>{route.title}</title>
      <base target="_top" />
      <link rel="stylesheet" href="/assets/app/app.css" />
      {assets.stylesHead}
      <script src="/assets/htmx.js"></script>
    </head>
    <body class="dash dv3-widget-document">
      <main class={`widget widget--${route.kind}`} aria-labelledby="widget-title">
        <header class="widget__header">
          <h1 id="widget-title" class="widget__title">
            {route.title}
          </h1>
        </header>
        <div class="widget__sub">
          <ParamsForm route={route} path={path} values={values} />
        </div>
        <div class="widget__body">{body}</div>
      </main>
    </body>
  </html>
);

/**
 * Playground only: the demo data answers at once, so each widget waits a moment, to show that
 * every widget loads on its own (its spinner) without holding up the page or the others.
 */
const simulatedLoading = Effect.suspend(() => Effect.sleep(`${200 + Math.floor(Math.random() * 900)} millis`));

/** the route of one widget */
export const widgetRoute = (route: Route, path: `/${string}`) =>
  HttpRouter.add(
    "GET",
    path,
    Effect.gen(function* () {
      const decoded = yield* HttpServerRequest.schemaSearchParams(querySchema(route.params));
      const values = decoded as ValuesOf<Params> as Readonly<Record<string, string>>;
      yield* simulatedLoading;
      const body = yield* route.render(decoded as ValuesOf<Params>);
      return HttpServerResponse.html(`<!doctype html>${toHtml(<WidgetDocument route={route} path={path} values={values} body={body} />)}`);
    }).pipe(
      Effect.catchIf(Schema.isSchemaError, () =>
        Effect.succeed(HttpServerResponse.text("Diese Einstellung gibt es für dieses Widget nicht.", { status: 400 })),
      ),
    ),
  );

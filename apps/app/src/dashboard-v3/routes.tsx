/**
 * Dashboard v3 routes (docs/dashboard-roadmap/v3 *.md). The configuration is read and written
 * through DashboardConfigStore, the figures come from DashboardData; the module provides both.
 *
 * GET  /dashboard-v3?status                the dashboard: one iframe per widget (status=gespeichert|verworfen: after the editor)
 * GET  /dashboard-v3/config.json           the stored configuration, as the store holds it
 * GET  /dashboard-v3/widgets/<name>?…      each widget's own route (widget-page.tsx)
 * GET  /dashboard-v3/edit                  the editor, its draft the stored configuration
 * POST /dashboard-v3/edit                  the draft (w.id, w.href, w.size per widget, in order), revision, preview, op?:
 *                                          apply op to the draft (see `apply`); htmx gets the workspace, else the page
 * POST /dashboard-v3/edit/save             the draft and revision: validated and stored; back to the dashboard
 *
 * There are no temporary settings on the dashboard itself: a widget's selects change only its
 * own iframe. The editor's draft lives in its form; every change is checked by the rules in
 * core/config.ts, and saving checks the whole draft again.
 */

import { Data, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { toHtml } from "tsx-to-html";
import { document } from "../layout.js";
import type { AppModule } from "../module.js";
import { assets } from "./assets.js";
import { type Control, controlId, EditCard, menuButtonId, ViewCard } from "./card.js";
import {
  addWidget,
  type ConfigError,
  type DashboardConfig,
  Draft as DraftSchema,
  moveWidget,
  removeWidget,
  repair,
  resolve,
  setParam,
  validate,
} from "./core/config.js";
import type { GridName } from "./core/grid.js";
import { BASE, EDIT } from "./paths.js";
import { DashboardConfigStore, type RevisionConflict, type StoreError } from "./store.js";
import { DashboardPage, type EditorState, EditorChanged, FAB_ID, nav } from "./views.js";
import { widgetRoute } from "./widget-page.js";
import { defaultConfig, nameOf, registry } from "./widgets/catalog.js";
import { DashboardData } from "./widgets/data.js";

/** the playground has no sign-in: everyone edits the same dashboard (the product: the session's user) */
const USER = "demo";

const HTML = "text/html; charset=utf-8";
const { specs } = registry;

const isHtmx = Effect.map(HttpServerRequest.HttpServerRequest, (r) => r.headers["hx-request"] === "true");
const searchParams = Effect.map(HttpServerRequest.HttpServerRequest, (r) => new URL(r.url, "http://localhost").searchParams);

const storeDown = (error: StoreError) =>
  Effect.logError("dashboard-v3 store", error.message, error.cause).pipe(
    Effect.as(HttpServerResponse.text("Die Übersicht ist gerade nicht verfügbar.", { status: 500 })),
  );

const badRequest = (text: string) => Effect.succeed(HttpServerResponse.text(text, { status: 400 }));

/** each widget resolved (its route, its values, its href rebuilt) with its route's entry; unknown ones dropped */
const resolved = (config: DashboardConfig) =>
  config.widgets.flatMap((w) => {
    const widget = resolve(specs, w);
    const route = widget && registry.byPath(widget.spec.path);
    return widget && route ? [{ widget, route }] : [];
  });

const viewCards = (config: DashboardConfig) => resolved(config).map(({ widget, route }) => <ViewCard widget={widget} route={route} />);

const editCards = (config: DashboardConfig) => {
  const all = resolved(config);
  return all.map(({ widget, route }, index) => <EditCard widget={widget} route={route} index={index} count={all.length} />);
};

const same = (a: DashboardConfig, b: DashboardConfig) => JSON.stringify(a) === JSON.stringify(b);

// ---- dashboard ----

const statusMessages: Record<string, string> = {
  gespeichert: "Ihre Übersicht ist gespeichert.",
  verworfen: "Die Änderungen wurden verworfen.",
};

const dashboardPage = Effect.gen(function* () {
  const status = (yield* searchParams).get("status") ?? "";
  const { config } = yield* (yield* DashboardConfigStore).get(USER);
  return document(<DashboardPage cards={viewCards(config)} message={statusMessages[status]} />);
}).pipe(Effect.catchTag("StoreError", storeDown));

const configJson = Effect.gen(function* () {
  const stored = yield* (yield* DashboardConfigStore).get(USER);
  return HttpServerResponse.text(JSON.stringify(stored, null, 2), { contentType: "application/json; charset=utf-8" });
}).pipe(Effect.catchTag("StoreError", storeDown));

// ---- editor: the draft from the form ----

class InvalidForm extends Data.TaggedError("InvalidForm")<{ readonly reason: string }> {}

const readForm = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap((r) => r.text),
  Effect.map((text) => new URLSearchParams(text)),
  Effect.mapError(() => new InvalidForm({ reason: "unreadable body" })),
);

/** the draft the form sends: each card's id, href and size, in page order; checked against the rules */
const draftOf = (form: URLSearchParams) =>
  Effect.gen(function* () {
    const ids = form.getAll("w.id");
    const hrefs = form.getAll("w.href");
    const sizes = form.getAll("w.size");
    if (hrefs.length !== ids.length || sizes.length !== ids.length) {
      return yield* Effect.fail(new InvalidForm({ reason: "the widget fields do not line up" }));
    }
    const widgets = ids.map((id, i) => ({ id, href: hrefs[i], size: sizes[i] }));
    const draft = yield* Schema.decodeUnknownEffect(DraftSchema)({ widgets }).pipe(
      Effect.mapError(() => new InvalidForm({ reason: "not a configuration" })),
    );
    return yield* validate(specs, draft);
  });

const previewOf = (form: URLSearchParams): GridName => (form.get("preview") === "narrow" ? "narrow" : "wide");
const revisionOf = (form: URLSearchParams) => {
  const revision = Number(form.get("revision"));
  return Number.isInteger(revision) && revision >= 0 ? revision : 0;
};

// ---- editor: changes ----

const newId = Effect.sync(() => `w-${crypto.randomUUID().slice(0, 8)}`);

const routeOf = (draft: DashboardConfig, id: string) => {
  const widget = draft.widgets.find((w) => w.id === id);
  const read = widget && resolve(specs, widget);
  return read && registry.byPath(read.spec.path);
};

const nameFor = (draft: DashboardConfig, id: string) => {
  const route = routeOf(draft, id);
  return route ? `„${nameOf(route)}“` : "Das Widget";
};

/** "Position 3 von 8, Spalte 7, Reihe 3" (its stored position, on the wide grid) */
const placeOf = (draft: DashboardConfig, id: string) => {
  const index = draft.widgets.findIndex((w) => w.id === id);
  const position = draft.widgets[index]?.position;
  return `Position ${index + 1} von ${draft.widgets.length}${position ? `, Spalte ${position.x}, Reihe ${position.y}` : ""}`;
};

interface Outcome {
  readonly draft: DashboardConfig;
  readonly message: string;
  readonly focus?: string | undefined;
}

const refused = (error: ConfigError) => {
  switch (error._tag) {
    case "UnknownWidget":
      return "Dieses Widget gibt es nicht.";
    case "WidgetNotFound":
      return "Dieses Widget ist nicht im Entwurf.";
    case "DuplicateWidgetId":
      return "Dieses Widget ist schon im Entwurf.";
    case "ParamNotAllowed":
      return "Diese Einstellung gibt es nicht.";
  }
};

/** after a move in a card's panel: the button used, or the position field if that button is now disabled */
const focusAfterMove = (draft: DashboardConfig, id: string, control: string | undefined): string => {
  const index = draft.widgets.findIndex((w) => w.id === id);
  if (index === -1) return menuButtonId(id);
  const last = draft.widgets.length - 1;
  const disabled: Record<string, boolean> = {
    "pos-first": index === 0,
    "pos-dec": index === 0,
    "pos-inc": index === last,
    "pos-last": index === last,
  };
  if (control === undefined || !(control in disabled)) return menuButtonId(id);
  return controlId(id, disabled[control] ? "pos-input" : (control as Control));
};

/**
 * What `op` asks for, applied to the draft (a refused change keeps the draft and says why):
 *
 *   move:<id>:<index>[:<control>]   the panel's position buttons (index counted in the result)
 *   setposition:<id>                the panel's position field (position.<id>, 1-based)
 *   moved:<id>                      a drag: the card is already at its new place in the form's order
 *   param:<id>:<key>                the panel's select for a param (param.<id>.<key>)
 *   add:<name>[:<index>]            the drawer: + appends, a drop inserts at an index
 *   remove:<id>                     the panel, or a drop on the floating button
 *   reset                           the default widgets
 *
 * The focus goes where the user can go on: a change made in a card's panel keeps the panel
 * open on the control used; a drag focuses the card's "…" button; after a removal the
 * neighbour's (none left: the floating button); after + in the drawer nowhere, so it stays on
 * the + button to add the next one.
 */
const apply = (draft: DashboardConfig, op: string, form: URLSearchParams): Effect.Effect<Outcome> => {
  const [verb = "", id = "", arg, control] = op.split(":");
  const done = (next: DashboardConfig, message: string, focus?: string): Outcome => ({ draft: next, message, focus });
  const moved = (next: DashboardConfig, focus: string) => done(next, `${nameFor(next, id)}: ${placeOf(next, id)}.`, focus);
  const change: Effect.Effect<Outcome, ConfigError> = (() => {
    switch (verb) {
      case "move":
        return moveWidget(draft, id, Number(arg)).pipe(Effect.map((next) => moved(next, focusAfterMove(next, id, control))));
      case "setposition": {
        const position = Number(form.get(`position.${id}`));
        if (!Number.isInteger(position)) {
          return Effect.succeed(done(draft, `Position: bitte eine ganze Zahl von 1 bis ${draft.widgets.length}.`, controlId(id, "pos-input")));
        }
        return moveWidget(draft, id, position - 1).pipe(Effect.map((next) => moved(next, controlId(id, "pos-input"))));
      }
      case "moved":
        return Effect.succeed(moved(draft, menuButtonId(id)));
      case "param": {
        const key = arg ?? "";
        const value = form.get(`param.${id}.${key}`) ?? "";
        return setParam(specs, draft, id, key, value).pipe(
          Effect.map((next) => {
            const p = routeOf(next, id)?.params[key];
            const label = p?.labels[value] ?? value;
            return done(next, `${nameFor(next, id)}: ${p?.label ?? key} „${label}“.`, controlId(id, `param-${key}`));
          }),
        );
      }
      case "add": {
        const route = registry.byName(id);
        const spec = route && specs.get(registry.pathOf(route));
        if (!spec) return Effect.succeed(done(draft, "Dieses Widget gibt es nicht."));
        return newId.pipe(
          Effect.flatMap((fresh) =>
            addWidget(draft, { spec, id: fresh, ...(arg === undefined ? {} : { index: Number(arg) }) }).pipe(
              Effect.map((next) =>
                done(
                  next,
                  `${nameFor(next, fresh)} hinzugefügt: ${placeOf(next, fresh)}.`,
                  // dropped on the grid: on it; added with + in the drawer: the focus stays there
                  arg === undefined ? undefined : menuButtonId(fresh),
                ),
              ),
            ),
          ),
        );
      }
      case "remove": {
        const index = draft.widgets.findIndex((w) => w.id === id);
        const neighbour = draft.widgets[index + 1] ?? draft.widgets[index - 1];
        return removeWidget(draft, id).pipe(
          Effect.map((next) => done(next, `${nameFor(draft, id)} entfernt.`, neighbour ? menuButtonId(neighbour.id) : FAB_ID)),
        );
      }
      case "reset":
        return Effect.succeed(done(repair(specs, defaultConfig), "Der Entwurf zeigt wieder die Standard-Widgets. Speichern übernimmt ihn."));
      default:
        return Effect.succeed(done(draft, ""));
    }
  })();
  // a refused change keeps the draft; the focus goes back to where it was asked for
  const back = verb === "setposition" ? controlId(id, "pos-input") : undefined;
  return change.pipe(Effect.catch((error) => Effect.succeed(done(draft, refused(error), back))));
};

const editorState = (draft: DashboardConfig, revision: number, preview: GridName, focus?: string) =>
  Effect.gen(function* () {
    const stored = yield* (yield* DashboardConfigStore).get(USER);
    const state: EditorState = { draft, revision, changed: !same(draft, stored.config), preview, focus };
    return { state, cards: editCards(draft) };
  });

const editPage = Effect.gen(function* () {
  const { config, revision } = yield* (yield* DashboardConfigStore).get(USER);
  const { state, cards } = yield* editorState(config, revision, "wide");
  return document(<DashboardPage cards={cards} edit={state} />);
}).pipe(Effect.catchTag("StoreError", storeDown));

const postEdit = Effect.gen(function* () {
  const form = yield* readForm;
  const outcome = yield* apply(yield* draftOf(form), form.get("op") ?? "", form);
  const { state, cards } = yield* editorState(outcome.draft, revisionOf(form), previewOf(form), outcome.focus);
  if (!(yield* isHtmx)) return document(<DashboardPage cards={cards} edit={state} message={outcome.message} />);
  return HttpServerResponse.text(toHtml(<EditorChanged cards={cards} state={state} message={outcome.message} />), { contentType: HTML });
}).pipe(
  Effect.catchTag("StoreError", storeDown),
  Effect.catch(() => badRequest("Ungültiger Entwurf")),
);

/**
 * Store the draft if nobody saved since the editor opened. If someone did, the editor comes
 * back with the draft and the newer revision: saving again overwrites on purpose.
 */
const postSave = Effect.gen(function* () {
  const form = yield* readForm;
  const draft = yield* draftOf(form);
  return yield* (yield* DashboardConfigStore).save(USER, draft, revisionOf(form)).pipe(
    Effect.as(HttpServerResponse.redirect(`${BASE}?status=gespeichert`, { status: 303 })),
    Effect.catchTag("RevisionConflict", (conflict: RevisionConflict) =>
      Effect.gen(function* () {
        const { state, cards } = yield* editorState(draft, conflict.actual, previewOf(form));
        const message =
          "Die Übersicht wurde inzwischen an anderer Stelle gespeichert. Speichern Sie erneut, um sie mit diesem Entwurf zu überschreiben, oder brechen Sie ab.";
        return document(<DashboardPage cards={cards} edit={state} message={message} />);
      }),
    ),
  );
}).pipe(
  Effect.catchTag("StoreError", storeDown),
  Effect.catch(() => badRequest("Ungültiger Entwurf")),
);

// ---- module ----

const Services = Layer.mergeAll(DashboardConfigStore.memory(specs, defaultConfig), DashboardData.demo);

const routes = Layer.unwrap(
  Effect.gen(function* () {
    const services = Layer.mergeAll(
      Layer.succeed(DashboardConfigStore, yield* DashboardConfigStore),
      Layer.succeed(DashboardData, yield* DashboardData),
    );
    return Layer.mergeAll(
      HttpRouter.add("GET", BASE, dashboardPage),
      HttpRouter.add("GET", `${BASE}/config.json`, configJson),
      HttpRouter.add("GET", EDIT, editPage),
      HttpRouter.add("POST", EDIT, postEdit),
      HttpRouter.add("POST", `${EDIT}/save`, postSave),
      ...registry.widgets.map((route) => widgetRoute(route, registry.pathOf(route))),
    ).pipe(HttpRouter.provideRequest(services));
  }),
);

export const DashboardV3Module: AppModule = {
  nav,
  routes: Layer.mergeAll(routes, assets.routes).pipe(Layer.provide(Services)),
};

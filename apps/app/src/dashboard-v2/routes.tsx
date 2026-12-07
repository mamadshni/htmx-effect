/**
 * Dashboard v2 routes. The configuration is read and written through DashboardConfigStore,
 * the figures come from DashboardData; the module provides both.
 *
 * GET  /dashboard-v2?status&<id>.<key>     the dashboard (status=gespeichert|verworfen: after the editor), with
 *                                           temporary settings from the URL (e.g. w-3f9a.period=vorjahr)
 * GET  /dashboard-v2/config.json            the stored configuration, as the store holds it
 * GET  /dashboard-v2/widgets/:id?<id>.<key>  one card with a temporary setting (nothing stored); htmx gets the
 *                                           card and the page's new URL, else a redirect to the page with it
 * GET  /dashboard-v2/edit                   the editor, its draft the stored configuration
 * POST /dashboard-v2/edit                   the draft (w.id, w.type, w.columns, w.settings per widget, in order),
 *                                           revision, preview, op?: apply op to the draft (see `apply`); htmx gets
 *                                           the workspace, else the page
 * POST /dashboard-v2/edit/save              the draft and revision: validated and stored; back to the dashboard
 *
 * The editor's draft lives in its form, not on the server (views.tsx). Every change is checked
 * by the rules in core/config.ts, and saving checks the whole draft again: a client can send
 * anything, only valid configurations are stored.
 */

import { Data, Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { toHtml } from "tsx-to-html";
import { document } from "../layout.js";
import type { AppModule } from "../module.js";
import { BASE, type Control, controlId, EDIT, menuButtonId, nameOf, paramName, renderWidget, viewUrl } from "./card.js";
import {
  addWidget,
  applyOverrides,
  type ConfigError,
  configureWidget,
  type DashboardConfig,
  DashboardConfig as DashboardConfigSchema,
  moveWidget,
  type Overrides,
  removeWidget,
  repair,
  resizeWidget,
  validate,
} from "./core/config.js";
import { GRID, type GridName, place } from "./core/grid.js";
import { DashboardConfigStore, RevisionConflict, StoreError } from "./store.js";
import { assets, DashboardPage, type EditorState, EditorChanged, FAB_ID, nav } from "./views.js";
import { defaultConfig, registry } from "./widgets/catalog.js";
import { DashboardData } from "./widgets/data.js";

/** the playground has no sign-in: everyone edits the same dashboard (the product: the session's user) */
const USER = "demo";

const HTML = "text/html; charset=utf-8";
const { specs } = registry;

const isHtmx = Effect.map(HttpServerRequest.HttpServerRequest, (r) => r.headers["hx-request"] === "true");
const searchParams = Effect.map(HttpServerRequest.HttpServerRequest, (r) => new URL(r.url, "http://localhost").searchParams);

const storeDown = (error: StoreError) =>
  Effect.logError("dashboard-v2 store", error.message, error.cause).pipe(
    Effect.as(HttpServerResponse.text("Die Übersicht ist gerade nicht verfügbar.", { status: 500 })),
  );

const badRequest = (text: string) => Effect.succeed(HttpServerResponse.text(text, { status: 400 }));

/** the cards of a configuration; `edit`: as the editor shows them */
const cardsOf = (config: DashboardConfig, edit = false) =>
  Effect.forEach(config.widgets, (widget, index) =>
    renderWidget(widget, edit ? { edit: { index, count: config.widgets.length } } : {}),
  );

const same = (a: DashboardConfig, b: DashboardConfig) => JSON.stringify(a) === JSON.stringify(b);

// ---- dashboard ----

const statusMessages: Record<string, string> = {
  gespeichert: "Ihre Übersicht ist gespeichert.",
  verworfen: "Die Änderungen wurden verworfen.",
};

/** the page's temporary settings, from its URL: `<id>.<key>=<value>` (anything else is ignored) */
const overridesFrom = (params: URLSearchParams): Overrides => {
  const overrides = new Map<string, Record<string, string>>();
  for (const [name, value] of params) {
    const dot = name.lastIndexOf(".");
    if (dot <= 0) continue;
    const id = name.slice(0, dot);
    overrides.set(id, { ...overrides.get(id), [name.slice(dot + 1)]: value });
  }
  return overrides;
};

const paramsOf = (overrides: Overrides) =>
  new URLSearchParams([...overrides].flatMap(([id, settings]) => Object.entries(settings).map(([key, value]) => [paramName(id, key), value])));

/**
 * What the dashboard shows: the stored configuration with the temporary settings on top, and
 * the URL parameters for what really differs (invalid or unchanged ones dropped).
 */
const viewOf = (stored: DashboardConfig, params: URLSearchParams) => {
  const shown = applyOverrides(specs, stored, overridesFrom(params));
  return { config: shown.config, params: paramsOf(shown.overrides) };
};

/** a card as the dashboard shows it: its settings maybe temporary */
const viewCard = (view: ReturnType<typeof viewOf>, index: number) =>
  renderWidget(view.config.widgets[index]!, { view: { params: view.params } });

const dashboardPage = Effect.gen(function* () {
  const params = yield* searchParams;
  const status = params.get("status") ?? "";
  const { config } = yield* (yield* DashboardConfigStore).get(USER);
  const view = viewOf(config, params);
  const cards = yield* Effect.forEach(config.widgets, (_, index) => viewCard(view, index));
  return document(<DashboardPage cards={cards} message={statusMessages[status]} />);
}).pipe(Effect.catchTag("StoreError", storeDown));

const configJson = Effect.gen(function* () {
  const stored = yield* (yield* DashboardConfigStore).get(USER);
  return HttpServerResponse.text(JSON.stringify(stored, null, 2), { contentType: "application/json; charset=utf-8" });
}).pipe(Effect.catchTag("StoreError", storeDown));

/**
 * One card drawn with a temporary setting (nothing is stored). The page's other temporary
 * settings come from its URL (htmx sends it: HX-Current-URL), this card's from the request;
 * htmx swaps in the card and moves the page's URL along (HX-Push-Url), so back, reload and
 * shared links show the same. Without htmx: the page with them.
 */
const widgetView = Effect.gen(function* () {
  const { id = "" } = yield* HttpRouter.params;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const asked = yield* searchParams;
  const current = request.headers["hx-current-url"];
  const page = current ? new URL(current, "http://localhost").searchParams : new URLSearchParams();
  const own = (name: string) => name.startsWith(`${id}.`);
  const merged = new URLSearchParams([...[...page].filter(([n]) => !own(n)), ...[...asked].filter(([n]) => own(n))]);

  const { config } = yield* (yield* DashboardConfigStore).get(USER);
  const view = viewOf(config, merged);
  const url = viewUrl(view.params);
  if (!(yield* isHtmx)) return HttpServerResponse.redirect(url, { status: 303 });
  const index = config.widgets.findIndex((w) => w.id === id);
  if (index === -1) return HttpServerResponse.text("Dieses Widget ist nicht auf der Übersicht.", { status: 404 });
  const card = yield* viewCard(view, index);
  return HttpServerResponse.text(toHtml(card), { contentType: HTML, headers: { "HX-Push-Url": url } });
}).pipe(Effect.catchTag("StoreError", storeDown));

// ---- editor: the draft from the form ----

class InvalidForm extends Data.TaggedError("InvalidForm")<{ readonly reason: string }> {}

const readForm = HttpServerRequest.HttpServerRequest.pipe(
  Effect.flatMap((r) => r.text),
  Effect.map((text) => new URLSearchParams(text)),
  Effect.mapError(() => new InvalidForm({ reason: "unreadable body" })),
);

/**
 * The draft the form sends: the fields of each card, in page order. The four lists must be
 * equally long (one entry per card); the result is checked against the rules.
 */
const draftOf = (form: URLSearchParams) =>
  Effect.gen(function* () {
    const ids = form.getAll("w.id");
    const types = form.getAll("w.type");
    const columns = form.getAll("w.columns");
    const settings = form.getAll("w.settings");
    if (![types, columns, settings].every((list) => list.length === ids.length)) {
      return yield* Effect.fail(new InvalidForm({ reason: "the widget fields do not line up" }));
    }
    const widgets = yield* Effect.forEach(ids, (id, i) =>
      Effect.try({
        try: () => ({ id, type: types[i]!, columns: Number(columns[i]), settings: JSON.parse(settings[i]!) as unknown }),
        catch: () => new InvalidForm({ reason: "unreadable settings" }),
      }),
    );
    const draft = yield* Schema.decodeUnknownEffect(DashboardConfigSchema)({ version: 1, widgets }).pipe(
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

const nameFor = (draft: DashboardConfig, id: string) => {
  const type = draft.widgets.find((w) => w.id === id)?.type;
  const definition = type === undefined ? undefined : registry.byType(type);
  return definition ? `„${nameOf(definition)}“` : "Das Widget";
};

/** "Position 3 von 8, Reihe 2" (rows on the wide grid) */
const placeOf = (draft: DashboardConfig, id: string) => {
  const index = draft.widgets.findIndex((w) => w.id === id);
  const cells = place(
    draft.widgets.map((w) => w.columns),
    GRID.wide,
  );
  return `Position ${index + 1} von ${draft.widgets.length}, Reihe ${cells[index]?.row ?? 1}`;
};

interface Outcome {
  readonly draft: DashboardConfig;
  readonly message: string;
  readonly focus?: string | undefined;
}

const refused = (error: ConfigError) => {
  switch (error._tag) {
    case "UnknownWidgetType":
      return "Dieses Widget gibt es nicht.";
    case "WidgetNotFound":
      return "Dieses Widget ist nicht im Entwurf.";
    case "DuplicateWidgetId":
      return "Dieses Widget ist schon im Entwurf.";
    case "ColumnsNotAllowed":
      return `Diese Breite geht nicht: ${error.min} bis ${error.max} Spalten.`;
    case "SettingNotAllowed":
      return "Diese Einstellung gibt es nicht.";
  }
};

/** after a change in a card's panel: the control used, or its number field if that control is now disabled */
const focusInPanel = (draft: DashboardConfig, id: string, control: string | undefined): string => {
  const index = draft.widgets.findIndex((w) => w.id === id);
  const widget = draft.widgets[index];
  const spec = widget && specs.get(widget.type);
  if (!widget || !spec) return menuButtonId(id);
  const last = draft.widgets.length - 1;
  const disabled: Record<string, boolean> = {
    "cols-dec": widget.columns <= spec.columns.min,
    "cols-inc": widget.columns >= spec.columns.max,
    "pos-first": index === 0,
    "pos-dec": index === 0,
    "pos-inc": index === last,
    "pos-last": index === last,
  };
  if (control === undefined || !(control in disabled || control.endsWith("-input"))) return menuButtonId(id);
  if (disabled[control]) return controlId(id, control.startsWith("cols") ? "cols-input" : "pos-input");
  return controlId(id, control as Control);
};

/**
 * What `op` asks for, applied to the draft (a refused change keeps the draft and says why):
 *
 *   move:<id>:<index>[:<control>]    the panel's position buttons (index counted in the result)
 *   setposition:<id>                 the panel's position field (position.<id>, 1-based)
 *   moved:<id>                       a drag: the card is already at its new place in the form's order
 *   resize:<id>:<cols>[:<control>]   the panel's width buttons, or a drag of the card's edge
 *   setting:<id>:<key>[:<value>]     the panel's settings: a switch's button names the value, a select
 *                                    sends its field (setting.<id>.<key>)
 *   setcolumns:<id>                  the panel's width field (columns.<id>)
 *   add:<type>[:<i>]                 the drawer: + appends, a drop inserts at an index
 *   remove:<id>                      the panel, or a drop on the floating button
 *   reset                            the default widgets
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
  const resized = (next: DashboardConfig, focus: string) => {
    const columns = next.widgets.find((w) => w.id === id)?.columns;
    return done(next, `${nameFor(next, id)} ist jetzt ${columns} von 12 Spalten breit: ${placeOf(next, id)}.`, focus);
  };
  const change: Effect.Effect<Outcome, ConfigError> = (() => {
    switch (verb) {
      case "move":
        return moveWidget(draft, id, Number(arg)).pipe(Effect.map((next) => moved(next, focusInPanel(next, id, control))));
      case "setposition": {
        const position = Number(form.get(`position.${id}`));
        if (!Number.isInteger(position)) {
          return Effect.succeed(done(draft, `Position: bitte eine ganze Zahl von 1 bis ${draft.widgets.length}.`, controlId(id, "pos-input")));
        }
        return moveWidget(draft, id, position - 1).pipe(Effect.map((next) => moved(next, controlId(id, "pos-input"))));
      }
      case "moved":
        return Effect.succeed(moved(draft, menuButtonId(id)));
      case "resize":
        return resizeWidget(specs, draft, id, Number(arg)).pipe(
          Effect.map((next) => resized(next, control === undefined ? menuButtonId(id) : focusInPanel(next, id, control))),
        );
      case "setcolumns":
        return resizeWidget(specs, draft, id, Number(form.get(`columns.${id}`))).pipe(
          Effect.map((next) => resized(next, controlId(id, "cols-input"))),
        );
      case "setting": {
        // a switch's button names its value; a select sends its field
        const key = arg ?? "";
        const value = control ?? form.get(`setting.${id}.${key}`) ?? "";
        return configureWidget(specs, draft, id, key, value).pipe(
          Effect.map((next) => {
            const definition = registry.byType(next.widgets.find((w) => w.id === id)?.type ?? "");
            const setting = definition?.settings[key];
            const label = setting?.options.find((o) => o.value === value)?.label ?? value;
            const focus = controlId(id, control === undefined ? `set-${key}` : `set-${key}-${value}`);
            return done(next, `${nameFor(next, id)}: ${setting?.label ?? key} „${label}“.`, focus);
          }),
        );
      }
      case "add":
        return newId.pipe(
          Effect.flatMap((fresh) =>
            addWidget(specs, draft, { type: id, id: fresh, ...(arg === undefined ? {} : { index: Number(arg) }) }).pipe(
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
  const back = verb === "setcolumns" ? controlId(id, "cols-input") : verb === "setposition" ? controlId(id, "pos-input") : undefined;
  return change.pipe(Effect.catch((error) => Effect.succeed(done(draft, refused(error), back))));
};

const editorState = (draft: DashboardConfig, revision: number, preview: GridName, focus?: string) =>
  Effect.gen(function* () {
    const stored = yield* (yield* DashboardConfigStore).get(USER);
    const state: EditorState = { draft, revision, changed: !same(draft, stored.config), preview, focus };
    return { state, cards: yield* cardsOf(draft, true) };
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
  return HttpServerResponse.text(toHtml(<EditorChanged cards={cards} state={state} message={outcome.message} />), {
    contentType: HTML,
  });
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
      HttpRouter.add("GET", `${BASE}/widgets/:id`, widgetView),
      HttpRouter.add("GET", EDIT, editPage),
      HttpRouter.add("POST", EDIT, postEdit),
      HttpRouter.add("POST", `${EDIT}/save`, postSave),
    ).pipe(HttpRouter.provideRequest(services));
  }),
);

export const DashboardV2Module: AppModule = {
  nav,
  routes: Layer.mergeAll(routes, assets.routes).pipe(Layer.provide(Services)),
};

/**
 * Dashboard module routes. Handlers read the layout through DashboardStore and the figures
 * through DashboardData; the module provides both (one instance each for all requests).
 *
 * GET  /dashboard?status                  the start page (status=gespeichert|verworfen: after edit mode)
 * POST /dashboard/widgets/:id/settings    key, value: set a widget's period or variant; htmx gets the widget, else a redirect
 * POST /dashboard/remove                  widget: take it off the page (the widget menu), back to the page
 * GET  /dashboard/edit?q                  the start page in edit mode, showing the draft; q filters the widget list
 * GET  /dashboard/edit/catalog?q          the widget list alone, for the search field (htmx)
 * POST /dashboard/edit/add                widget, index?, from?: put a widget in the draft (default: at the end)
 * POST /dashboard/edit/move               widget, index: its new place (counted in the result)
 * POST /dashboard/edit/resize             widget, size: its width in columns of 12
 * POST /dashboard/edit/remove             widget
 * POST /dashboard/edit/reset              the draft becomes the default page
 * POST /dashboard/edit/save               the draft becomes the start page; back to it
 * POST /dashboard/edit/cancel             the draft is dropped; back to the start page
 *
 * Edit mode changes the draft only. Its changes answer htmx with the grid, the widget list and
 * a status message; without htmx (no JavaScript) they redirect back to edit mode. A refused
 * change keeps the draft and says why. The browser previews drops itself
 * (client/dashboard-edit.ts) and posts the result.
 */

import { Effect, Layer, Schema } from "effect";
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http";
import { toHtml } from "tsx-to-html";
import { document } from "../layout.js";
import type { AppModule } from "../module.js";
import { available, catalog, defaultLayout, widgetById } from "./catalog.js";
import { DashboardData } from "./data.js";
import { add, configure, type Layout, type LayoutError, move, remove, resize, rowsOf, sizeShare } from "./layout.js";
import { positionsOf } from "./positions.js";
import { DashboardStore, StoreError } from "./store.js";
import { addButtonId, assets, CatalogList, Changed, DashboardPage, DROPZONE_ID, type EditState, nav, SEARCH_ID } from "./views.js";
import { DASHBOARD, EDIT, menuButtonId, nameOf, renderWidget } from "./widgets.js";

/** the playground has no sign-in: everyone edits the same start page */
const USER = "demo";

const HTML = "text/html; charset=utf-8";

const searchParams = Effect.map(HttpServerRequest.HttpServerRequest, (r) => new URL(r.url, "http://localhost").searchParams);

const storeDown = (error: StoreError) =>
  Effect.logError("dashboard store", error.message, error.cause).pipe(
    Effect.as(HttpServerResponse.text("Die Startseite ist gerade nicht verfügbar.", { status: 500 })),
  );

/** the widgets of a layout with their content; `edit`: as edit mode shows them */
const cardsOf = (layout: Layout, edit?: { readonly focus?: string | undefined }) => {
  const positions = positionsOf(layout.map((p) => p.size));
  return Effect.forEach(layout, (placement, index) => {
    const widget = widgetById(placement.widget);
    if (!widget) return Effect.succeed(null);
    const editing = edit && {
      position: positions[index]!,
      index,
      count: layout.length,
      autofocus: edit.focus === menuButtonId(widget.id),
    };
    return renderWidget(widget, placement, editing);
  });
};

const faultsShown = (layout: Layout) => layout.some((p) => p.widget === "stoerungen");

// ---- start page ----

const statusMessages: Record<string, string> = {
  gespeichert: "Ihre Startseite ist gespeichert.",
  verworfen: "Die Änderungen wurden verworfen.",
};

const dashboardPage = Effect.gen(function* () {
  const status = (yield* searchParams).get("status") ?? "";
  const layout = yield* (yield* DashboardStore).get(USER);
  const cards = yield* cardsOf(layout);
  return document(<DashboardPage cards={cards} faultsShown={faultsShown(layout)} message={statusMessages[status]} />);
}).pipe(Effect.catchTag("StoreError", storeDown));

const SettingForm = Schema.Struct({ key: Schema.String, value: Schema.String });

/** a widget's period or variant: stored, then the widget drawn with it */
const postSettings = Effect.gen(function* () {
  const { id = "" } = yield* HttpRouter.params;
  const request = yield* HttpServerRequest.HttpServerRequest;
  const { key, value } = yield* HttpServerRequest.schemaBodyUrlParams(SettingForm);
  const layout = yield* (yield* DashboardStore).update(USER, (l) => configure(catalog, l, id, key, value));
  if (request.headers["hx-request"] !== "true") return HttpServerResponse.redirect(DASHBOARD, { status: 303 });
  const placement = layout.find((p) => p.widget === id)!;
  const card = yield* renderWidget(widgetById(id)!, placement);
  return HttpServerResponse.text(toHtml(card), { contentType: HTML });
}).pipe(
  Effect.catchTags({
    UnknownWidget: () => Effect.succeed(HttpServerResponse.text("Dieses Widget gibt es nicht.", { status: 404 })),
    NotOnDashboard: () => Effect.succeed(HttpServerResponse.text("Dieses Widget ist nicht auf der Startseite.", { status: 404 })),
    SettingNotAllowed: () => Effect.succeed(HttpServerResponse.text("Diese Einstellung gibt es nicht.", { status: 400 })),
    StoreError: storeDown,
  }),
  Effect.catch(() => Effect.succeed(HttpServerResponse.text("Ungültiges Formular", { status: 400 }))),
);

const WidgetForm = Schema.Struct({ widget: Schema.String });

const removeFromPage = Effect.gen(function* () {
  const { widget } = yield* HttpServerRequest.schemaBodyUrlParams(WidgetForm);
  yield* (yield* DashboardStore).update(USER, (layout) => remove(layout, widget)).pipe(Effect.catchTag("NotOnDashboard", () => Effect.void));
  return HttpServerResponse.redirect(DASHBOARD, { status: 303 });
}).pipe(
  Effect.catchTag("StoreError", storeDown),
  Effect.catch(() => Effect.succeed(HttpServerResponse.text("Ungültiges Formular", { status: 400 }))),
);

// ---- edit mode ----

/** the draft's widgets and what edit mode shows around them */
const editStateOf = (store: DashboardStore["Service"], query: string, focus?: string) =>
  Effect.gen(function* () {
    const { layout, changed } = yield* store.draft(USER);
    const cards = yield* cardsOf(layout, { focus });
    const edit: EditState = {
      available: available(layout, query),
      query,
      positions: positionsOf(layout.map((p) => p.size)),
      changed,
      focus,
    };
    return { layout, cards, edit };
  });

const editPage = Effect.gen(function* () {
  const query = (yield* searchParams).get("q") ?? "";
  const { layout, cards, edit } = yield* editStateOf(yield* DashboardStore, query);
  return document(<DashboardPage cards={cards} faultsShown={faultsShown(layout)} edit={edit} />);
}).pipe(Effect.catchTag("StoreError", storeDown));

const catalogFragment = Effect.gen(function* () {
  const query = (yield* searchParams).get("q") ?? "";
  const { layout } = yield* (yield* DashboardStore).draft(USER);
  return HttpServerResponse.text(toHtml(<CatalogList available={available(layout, query)} query={query} />), { contentType: HTML });
}).pipe(Effect.catchTag("StoreError", storeDown));

const nameFor = (widget: string) => {
  const found = widgetById(widget);
  return found ? `„${nameOf(found)}“` : "Dieses Widget";
};

/** "Position 3 von 8, Reihe 2" on the 12-column grid */
const placeOf = (layout: Layout, widget: string) => {
  const index = layout.findIndex((p) => p.widget === widget);
  return `Position ${index + 1} von ${layout.length}, Reihe ${rowsOf(layout)[index]}`;
};

/** why a change was refused, as the status message says it */
const refused = (error: LayoutError) => {
  switch (error._tag) {
    case "UnknownWidget":
      return "Dieses Widget gibt es nicht.";
    case "NotOnDashboard":
      return `${nameFor(error.widget)} ist nicht auf der Startseite.`;
    case "AlreadyOnDashboard":
      return `${nameFor(error.widget)} ist schon auf der Startseite.`;
    case "SizeNotAllowed":
      return `${nameFor(error.widget)} kann diese Breite nicht haben.`;
    case "SettingNotAllowed":
      return `${nameFor(error.widget)} hat diese Einstellung nicht.`;
  }
};

interface Outcome {
  readonly message: string;
  /** the id of the element to focus after the swap */
  readonly focus?: string | undefined;
}

const Query = { q: Schema.optional(Schema.String) };

const refusal = (error: LayoutError) => Effect.succeed<Outcome>({ message: refused(error) });

/**
 * An editor change: decode the form, run the change (`run` returns what to say), answer htmx
 * with the workspace, anything else with a redirect. A refused change keeps the layout.
 */
const editAction = <A extends { readonly q?: string | undefined }, E, R>(
  form: Effect.Effect<A, E, R>,
  run: (form: A, store: DashboardStore["Service"]) => Effect.Effect<Outcome, LayoutError | StoreError>,
) =>
  Effect.gen(function* () {
    const request = yield* HttpServerRequest.HttpServerRequest;
    const input = yield* form;
    const store = yield* DashboardStore;
    const outcome = yield* run(input, store).pipe(
      Effect.catchTags({
        UnknownWidget: refusal,
        NotOnDashboard: refusal,
        AlreadyOnDashboard: refusal,
        SizeNotAllowed: refusal,
        SettingNotAllowed: refusal,
      }),
    );
    if (request.headers["hx-request"] !== "true") return HttpServerResponse.redirect(EDIT, { status: 303 });
    const { cards, edit } = yield* editStateOf(store, input.q ?? "", outcome.focus);
    return HttpServerResponse.text(toHtml(<Changed message={outcome.message} cards={cards} edit={edit} />), { contentType: HTML });
  }).pipe(
    // the store failed (500), or the form could not be read (400)
    Effect.catch((error) =>
      error instanceof StoreError
        ? storeDown(error)
        : Effect.succeed(HttpServerResponse.text("Ungültiges Formular", { status: 400 })),
    ),
  );

/** the form fields, and the search (sent along by hx-include) */
const formOf = <F extends Schema.Struct.Fields>(fields: F) => Schema.Struct({ ...fields, ...Query });
const formBody = HttpServerRequest.schemaBodyUrlParams;

const Index = Schema.FiniteFromString;

/**
 * From the panel (from=panel, the keyboard way) the focus stays there: on the next widget's add
 * button (or the one before, or the search), so several can be added in a row. A drop focuses
 * the widget dropped.
 */
const postAdd = editAction(
  formBody(formOf({ widget: Schema.String, index: Schema.optional(Index), from: Schema.optional(Schema.String) })),
  ({ widget, index, from, q }, store) =>
    Effect.gen(function* () {
      const before = available((yield* store.draft(USER)).layout, q ?? "");
      const layout = yield* store.updateDraft(USER, (l) => add(catalog, l, widget, index));
      const at = before.findIndex((w) => w.id === widget);
      const next = before[at + 1] ?? before[at - 1];
      const focus = from !== "panel" ? menuButtonId(widget) : next ? addButtonId(next.id) : SEARCH_ID;
      return { message: `${nameFor(widget)} hinzugefügt: ${placeOf(layout, widget)}.`, focus };
    }),
);

const postMove = editAction(formBody(formOf({ widget: Schema.String, index: Index })), ({ widget, index }, store) =>
  store
    .updateDraft(USER, (layout) => move(layout, widget, index))
    .pipe(Effect.map((layout) => ({ message: `${nameFor(widget)}: ${placeOf(layout, widget)}.`, focus: menuButtonId(widget) }))),
);

const postResize = editAction(formBody(formOf({ widget: Schema.String, size: Index })), ({ widget, size }, store) =>
  store.updateDraft(USER, (layout) => resize(catalog, layout, widget, size)).pipe(
    Effect.map((layout) => {
      const placement = layout.find((p) => p.widget === widget)!;
      return {
        message: `${nameFor(widget)} nimmt jetzt ${sizeShare[placement.size]} ein: ${placeOf(layout, widget)}.`,
        focus: menuButtonId(widget),
      };
    }),
  ),
);

/** the focus goes to the widget that took its place (or the one before; none left: the drop zone) */
const postRemove = editAction(formBody(formOf({ widget: Schema.String })), ({ widget }, store) =>
  Effect.gen(function* () {
    const before = (yield* store.draft(USER)).layout;
    yield* store.updateDraft(USER, (layout) => remove(layout, widget));
    const at = before.findIndex((p) => p.widget === widget);
    const neighbour = before[at + 1] ?? before[at - 1];
    return { message: `${nameFor(widget)} entfernt.`, focus: neighbour ? menuButtonId(neighbour.widget) : DROPZONE_ID };
  }),
);

/** the reset button is outside the grid: the focus stays on it */
const postReset = editAction(formBody(formOf({})), (_, store) =>
  store
    .updateDraft(USER, DashboardStore.toDefault(defaultLayout))
    .pipe(Effect.as({ message: "Der Entwurf zeigt wieder die Standard-Widgets. Speichern übernimmt ihn." })),
);

/**
 * Leave edit mode: save the draft or drop it, then back to the start page (htmx follows the
 * redirect and takes the section and the status message from it).
 */
const leave = (run: (store: DashboardStore["Service"]) => Effect.Effect<unknown, StoreError>, status: string) =>
  Effect.gen(function* () {
    yield* run(yield* DashboardStore);
    return HttpServerResponse.redirect(`${DASHBOARD}?status=${status}`, { status: 303 });
  }).pipe(Effect.catchTag("StoreError", storeDown));

const postSave = leave((store) => store.save(USER), "gespeichert");
const postCancel = leave((store) => store.discard(USER), "verworfen");

// ---- module ----

const Services = Layer.mergeAll(DashboardStore.memory(catalog, defaultLayout), DashboardData.demo);

const routes = Layer.unwrap(
  Effect.gen(function* () {
    const services = Layer.mergeAll(
      Layer.succeed(DashboardStore, yield* DashboardStore),
      Layer.succeed(DashboardData, yield* DashboardData),
    );
    return Layer.mergeAll(
      HttpRouter.add("GET", DASHBOARD, dashboardPage),
      HttpRouter.add("POST", `${DASHBOARD}/widgets/:id/settings`, postSettings),
      HttpRouter.add("POST", `${DASHBOARD}/remove`, removeFromPage),
      HttpRouter.add("GET", EDIT, editPage),
      HttpRouter.add("GET", `${EDIT}/catalog`, catalogFragment),
      HttpRouter.add("POST", `${EDIT}/add`, postAdd),
      HttpRouter.add("POST", `${EDIT}/move`, postMove),
      HttpRouter.add("POST", `${EDIT}/resize`, postResize),
      HttpRouter.add("POST", `${EDIT}/remove`, postRemove),
      HttpRouter.add("POST", `${EDIT}/reset`, postReset),
      HttpRouter.add("POST", `${EDIT}/save`, postSave),
      HttpRouter.add("POST", `${EDIT}/cancel`, postCancel),
    ).pipe(HttpRouter.provideRequest(services));
  }),
);

export const DashboardModule: AppModule = {
  nav,
  routes: Layer.mergeAll(routes, assets.routes).pipe(Layer.provide(Services)),
};

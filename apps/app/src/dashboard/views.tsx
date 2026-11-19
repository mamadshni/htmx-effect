/**
 * The start page (/dashboard), after the UX concept: a fixed greeting and notice above one
 * customizable section, the widget grid (tables are widgets too, their heading in their card).
 *
 * The section is edited where it is: "Widgets anpassen" swaps it for the same section in edit
 * mode (/dashboard/edit, the page htmx picks the section from; the address changes with it).
 * In edit mode the widgets sit in a grid of grey cells (12 columns, the rows they take and a
 * free one), the widgets not on the page are in a panel opened by a floating button, and every
 * change goes into a draft: "Speichern" makes it the start page, "Abbrechen" drops it, both
 * leave edit mode.
 *
 * Answers to htmx in edit mode are the grid (the workspace), the widget list and the draft
 * state (out of band), and the status message (out of band, into the live region that stays
 * on the page).
 */

import { Layout } from "../layout.js";
import { moduleAssets, type NavLink } from "../module.js";
import { categories, timeOf, type Widget } from "./catalog.js";
import { Thumbnail } from "./charts.js";
import { COLUMNS, type Position, rowCount } from "./positions.js";
import { DASHBOARD, EDIT, nameOf } from "./widgets.js";

export const nav: NavLink = { href: DASHBOARD, label: "Dashboard" };

export const assets = moduleAssets("dashboard", {
  styles: new URL("./dashboard.css", import.meta.url),
  script: new URL("./client/dashboard-edit.ts", import.meta.url),
});

export const addButtonId = (widget: string) => `dash-add-${widget}`;
export const DROPZONE_ID = "dash-dropzone";
export const DRAWER_ID = "dash-drawer";
export const SEARCH_ID = "dash-search";
const EDIT_LINK_ID = "dash-edit-link";

/** leave edit mode: the start page's section replaces this one, and its status message comes along */
const leaveProps = (action: string) => ({
  method: "post",
  action,
  "hx-post": action,
  "hx-target": "#dash-overview",
  "hx-select": "#dash-overview",
  "hx-select-oob": "#dash-status:innerHTML",
  "hx-swap": "outerHTML",
  "hx-push-url": DASHBOARD,
});

// ---- edit mode ----

/**
 * The widgets not on the page, by category. Its add buttons answer with the workspace like
 * every change; the list itself comes back out of band (`swap`). `focus`: the add button to
 * focus after the swap.
 */
export const CatalogList = ({
  available,
  query,
  focus,
  swap = false,
}: {
  available: ReadonlyArray<Widget>;
  query: string;
  focus?: string | undefined;
  swap?: boolean;
}) => (
  <div id="dash-catalog-list" class="dash-catalog__list" hx-swap-oob={swap ? "outerHTML" : undefined}>
    {categories.map((category) => {
      const items = available.filter((w) => w.category === category.id);
      return items.length === 0 ? null : (
        <section aria-labelledby={`dash-category-${category.id}`}>
          <h3 id={`dash-category-${category.id}`} class="dash-catalog__category">
            {category.label}
          </h3>
          <ul class="dash-catalog__items">
            {items.map((w) => (
              <li class="dash-catalog-item" data-catalog-widget={w.id} data-size={String(w.defaultSize)}>
                <Thumbnail kind={w.kind} />
                <span class="dash-catalog-item__text">
                  <span class="dash-catalog-item__title">{w.title}</span>
                  <span class="dash-catalog-item__period">{timeOf(w)}</span>
                </span>
                <form
                  method="post"
                  action={`${EDIT}/add`}
                  hx-post={`${EDIT}/add`}
                  hx-target="#dash-workspace"
                  hx-swap="outerHTML"
                  hx-include={`#${SEARCH_ID}`}
                >
                  <input type="hidden" name="widget" value={w.id} />
                  {/* added from the panel: the focus stays in it, to add the next one */}
                  <input type="hidden" name="from" value="panel" />
                  <button
                    type="submit"
                    id={addButtonId(w.id)}
                    class="dash-catalog-item__add"
                    aria-label={`${nameOf(w)} hinzufügen`}
                    autofocus={focus === addButtonId(w.id)}
                  >
                    +
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      );
    })}
    {available.length === 0 ? (
      <p class="dash-catalog__empty">
        {query ? `Kein weiteres Widget passt zu „${query}“.` : "Alle Widgets sind auf Ihrer Startseite."}
      </p>
    ) : null}
  </div>
);

export interface EditState {
  readonly available: ReadonlyArray<Widget>;
  readonly query: string;
  /** where each widget is, in order: the grey cells are drawn for these rows */
  readonly positions: ReadonlyArray<Position>;
  /** the draft differs from the saved start page */
  readonly changed: boolean;
  /** the element to focus after the swap (htmx focuses [autofocus]) */
  readonly focus?: string | undefined;
}

/** the grey cells behind the widgets: 12 per row, for the rows they take and one free row */
export const Cells = ({ rows }: { rows: number }) =>
  Array.from({ length: rows * COLUMNS }, (_, i) => (
    <div
      class="dash-cell"
      style={`grid-row: ${Math.floor(i / COLUMNS) + 1}; grid-column: ${(i % COLUMNS) + 1}`}
      aria-hidden="true"
    ></div>
  ));

/**
 * The grid in edit mode: what every change answers with. Its forms send the search along
 * (hx-include), so the widget list that comes back is still filtered.
 */
const Workspace = ({ cards, positions, focus }: { cards: ReadonlyArray<JSX.Node> } & Pick<EditState, "positions" | "focus">) => {
  const freeRow = rowCount(positions) + 1;
  return (
    <div id="dash-workspace" hx-target="this" hx-swap="outerHTML" hx-include={`#${SEARCH_ID}`}>
      <div id="dash-grid" class="dash-grid dash-grid--edit">
        <Cells rows={freeRow} />
        {cards}
        <div
          id={DROPZONE_ID}
          class="dash-dropzone"
          style={`--row: ${freeRow}`}
          tabindex="-1"
          autofocus={focus === DROPZONE_ID}
          data-dropzone
        >
          {cards.length === 0 ? "Ziehen Sie Widgets hierher, oder fügen Sie sie über „Widgets hinzufügen“ hinzu." : "Hier ablegen"}
        </div>
      </div>
    </div>
  );
};

const draftText = (changed: boolean) => (changed ? "Ungespeicherte Änderungen" : "Keine Änderungen");

/** "Ungespeicherte Änderungen": in the bar, updated out of band with every change */
const DraftState = ({ changed, swap = false }: { changed: boolean; swap?: boolean }) => (
  <p id="dash-draft-state" class={`dash-editbar__state${changed ? " is-changed" : ""}`} hx-swap-oob={swap ? "true" : undefined}>
    {draftText(changed)}
  </p>
);

const EditBar = ({ changed }: { changed: boolean }) => (
  <div class="dash-editbar">
    <div>
      {/* focused when edit mode opens, so a screen reader says where it is */}
      <h2 id="dash-overview-title" class="dash-section__title" tabindex="-1" autofocus>
        Ihre Übersicht anpassen
      </h2>
      <DraftState changed={changed} />
    </div>
    <div class="dash-editbar__actions">
      <form
        method="post"
        action={`${EDIT}/reset`}
        hx-post={`${EDIT}/reset`}
        hx-target="#dash-workspace"
        hx-swap="outerHTML"
        hx-include={`#${SEARCH_ID}`}
      >
        <button class="dash-button dash-button--ghost">Auf Standard zurücksetzen</button>
      </form>
      <form {...leaveProps(`${EDIT}/cancel`)}>
        <button class="dash-button dash-button--outline">Abbrechen</button>
      </form>
      <form {...leaveProps(`${EDIT}/save`)}>
        <button class="dash-button dash-button--primary">Speichern</button>
      </form>
    </div>
  </div>
);

/**
 * The widget list in a panel over the page's right side (a popover: the page stays usable, so
 * widgets can be dragged out of it; it closes when a drag starts, to show the whole grid).
 * Opened by the floating button, which, while a widget on the grid is dragged, is where it is
 * dropped to be removed.
 */
const Drawer = ({ available, query }: Pick<EditState, "available" | "query">) => (
  <>
    <button type="button" id="dash-fab" class="dash-fab" popovertarget={DRAWER_ID} data-remove-target>
      <span class="dash-fab__add">+ Widgets hinzufügen</span>
      <span class="dash-fab__remove" aria-hidden="true">
        Hier ablegen zum Entfernen
      </span>
    </button>
    <aside id={DRAWER_ID} class="dash-drawer" popover aria-labelledby="dash-drawer-title">
      <div class="dash-drawer__header">
        <h2 id="dash-drawer-title" class="dash-catalog__title">
          Widgets hinzufügen
        </h2>
        <button type="button" class="dash-drawer__close" popovertarget={DRAWER_ID} popovertargetaction="hide" aria-label="Schließen">
          ×
        </button>
      </div>
      <form role="search" method="get" action={EDIT} class="dash-search">
        <label for={SEARCH_ID} class="visually-hidden">
          Widgets suchen
        </label>
        <input
          type="search"
          id={SEARCH_ID}
          name="q"
          value={query}
          placeholder="Suche"
          autocomplete="off"
          hx-get={`${EDIT}/catalog`}
          hx-trigger="input changed delay:250ms, search"
          hx-target="#dash-catalog-list"
          hx-swap="outerHTML"
        />
      </form>
      <CatalogList available={available} query={query} />
    </aside>
  </>
);

/** the section in edit mode */
const EditSection = ({ cards, edit }: { cards: ReadonlyArray<JSX.Node>; edit: EditState }) => (
  <section id="dash-overview" class="dash-section dash-section--edit" aria-labelledby="dash-overview-title">
    <EditBar changed={edit.changed} />
    <p class="dash-edit__narrow">
      Die Startseite lässt sich ab einer Fensterbreite von 1024 px anpassen.
    </p>
    <p id="dash-edit-help" class="dash-edit__help">
      Ziehen Sie Widgets an ihrem Griff ⠿ an eine andere Stelle, oder auf „Hier ablegen zum Entfernen“. Neue Widgets
      finden Sie unter „Widgets hinzufügen“ unten rechts. Mit der Tastatur: Das Menü „…“ an jedem Widget verschiebt es,
      ändert seine Breite oder entfernt es. Auf Handy und Tablet stehen die Widgets in derselben Reihenfolge
      untereinander.
    </p>
    <Workspace cards={cards} positions={edit.positions} focus={edit.focus} />
    <Drawer available={edit.available} query={edit.query} />
  </section>
);

// ---- start page ----

/** the section as the start page shows it; `focusEdit`: back from edit mode, focus its button */
const ViewSection = ({ cards, focusEdit }: { cards: ReadonlyArray<JSX.Node>; focusEdit: boolean }) => {
  const enter = {
    href: EDIT,
    "hx-get": EDIT,
    "hx-target": "#dash-overview",
    "hx-select": "#dash-overview",
    "hx-swap": "outerHTML",
    "hx-push-url": "true",
  };
  return (
    <section id="dash-overview" class="dash-section" aria-labelledby="dash-overview-title">
      <div class="dash-section__header">
        <h2 id="dash-overview-title" class="dash-section__title">
          Ihre Übersicht
        </h2>
        <a id={EDIT_LINK_ID} class="dash-button dash-button--outline" {...enter} autofocus={focusEdit}>
          + Widgets anpassen
        </a>
      </div>
      {cards.length > 0 ? (
        <div class="dash-grid">{cards}</div>
      ) : (
        <p class="dash-panel dash-empty">
          Auf Ihrer Startseite sind keine Widgets. <a {...enter}>Widgets hinzufügen</a>
        </p>
      )}
    </section>
  );
};

export interface PageProps {
  readonly cards: ReadonlyArray<JSX.Node>;
  /** the widget listing faults is on the page, so the notice links to it */
  readonly faultsShown: boolean;
  /** for the live region: "Gespeichert." after leaving edit mode */
  readonly message?: string | undefined;
  /** edit mode */
  readonly edit?: EditState | undefined;
}

export const DashboardPage = ({ cards, faultsShown, message, edit }: PageProps) => (
  <Layout title={edit ? "Startseite anpassen" : "Startseite"} current={nav} head={assets.head}>
    <main class="page page--wide dash" lang="de">
      <h1 class="dash__greeting">
        Hallo Max Mustermann,
        <br />
        willkommen in Ihrer E-Mobilitätsverwaltung
      </h1>

      {/* a system message: fixed, not a widget */}
      <section class="dash-notice" aria-labelledby="dash-notice-title">
        <span class="dash-notice__icon" aria-hidden="true">
          🔔
        </span>
        <div>
          <h2 id="dash-notice-title" class="dash-notice__title">
            Störung an Ihrer Ladestation
          </h2>
          <p>
            Sie haben 3 Störungen an Ihren Ladestationen.{" "}
            {faultsShown ? <a href="#widget-stoerungen">Jetzt anschauen</a> : null}
          </p>
        </div>
      </section>

      <div id="dash-status" class="dash-status" role="status" aria-live="polite">
        {message}
      </div>

      {edit ? <EditSection cards={cards} edit={edit} /> : <ViewSection cards={cards} focusEdit={message !== undefined} />}
    </main>
  </Layout>
);

/** the answer to a change in edit mode: the grid, the widget list, the draft state and the message */
export const Changed = ({ message, cards, edit }: { message: string; cards: ReadonlyArray<JSX.Node>; edit: EditState }) => (
  <>
    <Workspace cards={cards} positions={edit.positions} focus={edit.focus} />
    <CatalogList available={edit.available} query={edit.query} focus={edit.focus} swap />
    <DraftState changed={edit.changed} swap />
    <div id="dash-status" hx-swap-oob="innerHTML">
      {message}
    </div>
  </>
);

/**
 * The page (/dashboard-v3) and its editor (/dashboard-v3/edit).
 *
 * The dashboard is a grid of cards, each with its widget route in an iframe (card.tsx). The
 * editor is v2's (docs/dashboard-roadmap/v3 Editor.md) without anything that changes a size:
 * the draft is the editor form itself, every card carries its widget as hidden fields (w.id,
 * w.href, w.size), so the form's fields in document order ARE the widgets array. A change posts the
 * whole form plus the change asked for (op); the server applies it, checks the result and
 * answers with the workspace drawn anew. "Speichern" stores the draft.
 *
 * Only the workspace is swapped on a change: the bar, the drawer (with its search and focus)
 * and the floating button stay, so several widgets can be added in a row.
 */

import { Layout } from "../layout.js";
import type { NavLink } from "../module.js";
import { assets } from "./assets.js";
import { sizeStyle, sizeText } from "./card.js";
import type { DashboardConfig } from "./core/config.js";
import { GRID, type GridName } from "./core/grid.js";
import { BASE, EDIT } from "./paths.js";
import { Thumbnail } from "./widgets/charts.js";
import { nameOf, registry } from "./widgets/catalog.js";

export const nav: NavLink = { href: BASE, label: "Dashboard v3" };

export const EDITOR_ID = "dv3-editor";
export const WORKSPACE_ID = "dv3-workspace";
export const DRAWER_ID = "dv3-drawer";
export const FAB_ID = "dv3-fab";
const SEARCH_ID = "dv3-search";

// ---- dashboard ----

const ViewSection = ({ cards }: { cards: ReadonlyArray<JSX.Node> }) => (
  <section id="dv3-overview" class="dash-section" aria-labelledby="dv3-overview-title">
    <div class="dash-section__header">
      <h2 id="dv3-overview-title" class="dash-section__title">
        Ihre Übersicht
      </h2>
      <div class="dv3-actions">
        <a class="dash-button" href={`${BASE}/config.json`}>
          Gespeicherte Konfiguration (JSON)
        </a>
        <a
          class="dash-button dash-button--outline"
          href={EDIT}
          hx-get={EDIT}
          hx-target="#dv3-overview"
          hx-select="#dv3-overview"
          hx-swap="outerHTML"
          hx-push-url="true"
        >
          + Widgets anpassen
        </a>
      </div>
    </div>
    {cards.length > 0 ? (
      <div class="dv3-grid">{cards}</div>
    ) : (
      <p class="dash-panel">
        Auf Ihrer Übersicht sind keine Widgets. <a href={EDIT}>Widgets hinzufügen</a>
      </p>
    )}
  </section>
);

// ---- editor ----

export interface EditorState {
  readonly draft: DashboardConfig;
  /** the revision the draft started from: saving checks nobody saved since */
  readonly revision: number;
  /** the draft differs from what is stored */
  readonly changed: boolean;
  /** which grid the preview shows */
  readonly preview: GridName;
  /** the element to focus after a change */
  readonly focus?: string | undefined;
}

/**
 * Every widget, by category (a widget can be added more than once). An item is dragged onto
 * the grid, or added at the end with its + button.
 */
const Catalog = () => (
  <div class="dash-catalog__list">
    {registry.categories.map((c) => (
      <section aria-labelledby={`dv3-category-${c.id}`} data-category>
        <h3 id={`dv3-category-${c.id}`} class="dash-catalog__category">
          {c.label}
        </h3>
        <ul class="dash-catalog__items">
          {registry.widgets
            .filter((w) => w.category === c.id)
            .map((w) => (
              <li
                class="dash-catalog-item"
                data-catalog-name={w.name}
                data-size={w.defaultSize}
                data-style={sizeStyle(w.defaultSize)}
                data-search={`${w.title} ${w.description} ${c.label}`.toLocaleLowerCase("de")}
              >
                <Thumbnail kind={w.kind} />
                <span class="dash-catalog-item__text">
                  <span class="dash-catalog-item__title">{w.title}</span>
                  <span class="dash-catalog-item__period">{sizeText(w.defaultSize)}</span>
                </span>
                <button
                  type="submit"
                  class="dash-catalog-item__add"
                  name="op"
                  value={`add:${w.name}`}
                  hx-post={EDIT}
                  aria-label={`${nameOf(w)} hinzufügen`}
                >
                  +
                </button>
              </li>
            ))}
        </ul>
      </section>
    ))}
    <p class="dash-catalog__empty" hidden data-catalog-empty>
      Kein Widget passt zur Suche.
    </p>
  </div>
);

/**
 * The widget drawer over the page's right side (a popover: the page stays usable, so widgets
 * can be dragged out of it). Opened by the floating button, which, while a widget on the grid
 * is dragged, is where it is dropped to be removed.
 */
const Drawer = () => (
  <>
    <button type="button" id={FAB_ID} class="dash-fab" popovertarget={DRAWER_ID} data-remove-target>
      <span class="dash-fab__add">+ Widgets hinzufügen</span>
      <span class="dash-fab__remove" aria-hidden="true">
        Hier ablegen zum Entfernen
      </span>
    </button>
    <aside id={DRAWER_ID} class="dash-drawer" popover aria-labelledby="dv3-drawer-title">
      <div class="dash-drawer__header">
        <h2 id="dv3-drawer-title" class="dash-catalog__title">
          Widgets hinzufügen
        </h2>
        <button type="button" class="dash-drawer__close" popovertarget={DRAWER_ID} popovertargetaction="hide" aria-label="Schließen">
          ×
        </button>
      </div>
      <p class="dash-drawer__help">Ziehen Sie ein Widget an seine Stelle, oder fügen Sie es mit + am Ende hinzu.</p>
      <div class="dash-search" role="search">
        <label for={SEARCH_ID} class="visually-hidden">
          Widgets suchen
        </label>
        {/* no name: not part of the draft; filtered in the browser (client/editor.ts) */}
        <input type="search" id={SEARCH_ID} placeholder="Suche" autocomplete="off" data-catalog-search />
      </div>
      <Catalog />
    </aside>
  </>
);

const PreviewSwitch = ({ preview }: { preview: GridName }) => (
  <fieldset class="dv3-preview">
    <legend>Vorschau</legend>
    {(["wide", "narrow"] as const).map((grid) => (
      <label>
        <input type="radio" name="preview" value={grid} checked={grid === preview} />
        {grid === "wide" ? `Desktop (${GRID.wide} Spalten)` : `Tablet und Handy (${GRID.narrow} Spalten)`}
      </label>
    ))}
  </fieldset>
);

/** "Ungespeicherte Änderungen": in the bar, updated out of band with every change */
const DraftState = ({ changed, swap = false }: { changed: boolean; swap?: boolean }) => (
  <p id="dv3-draft-state" class={`dash-editbar__state${changed ? " is-changed" : ""}`} hx-swap-oob={swap ? "true" : undefined}>
    {changed ? "Ungespeicherte Änderungen" : "Keine Änderungen"}
  </p>
);

/** what every change answers with: the grid (the cards carry the draft), the place to drop at the end, and the draft as JSON */
export const Workspace = ({
  cards,
  draft,
  focus,
}: {
  cards: ReadonlyArray<JSX.Node>;
  draft: DashboardConfig;
  /** the id of the element to focus after the swap (client/editor.ts); it may be outside the workspace */
  focus?: string | undefined;
}) => (
  <div id={WORKSPACE_ID} class="dv3-workspace" data-focus={focus}>
    {/* the preview switch picks the grid in CSS (:has), so it needs no request */}
    <div id="dv3-grid" class="dv3-grid dv3-grid--edit">
      {cards}
      <div class="dv3-dropzone" data-dropzone aria-hidden="true">
        {cards.length === 0 ? "Ziehen Sie Widgets hierher, oder fügen Sie sie über „Widgets hinzufügen“ hinzu." : "Hier ablegen"}
      </div>
    </div>
    <details class="dv3-json" data-keep-open>
      <summary>Entwurf als JSON (so wird er gespeichert)</summary>
      <pre>{JSON.stringify(draft, null, 2)}</pre>
    </details>
  </div>
);

/**
 * The editor: one form. Its buttons post it with htmx and swap the workspace; saving leaves it
 * like a link would (htmx takes the dashboard's section from the page the save redirects to).
 */
const Editor = ({ cards, state }: { cards: ReadonlyArray<JSX.Node>; state: EditorState }) => (
  <form id={EDITOR_ID} class="dv3-editor" method="post" action={EDIT} hx-post={EDIT} hx-target={`#${WORKSPACE_ID}`} hx-swap="outerHTML">
    {/* the default button: Enter in a number field (without JavaScript) only redraws, it does not reset */}
    <button type="submit" name="op" value="" class="visually-hidden" tabindex="-1" aria-hidden="true"></button>
    <input type="hidden" name="revision" value={String(state.revision)} />
    <div class="dash-editbar">
      <div>
        <h2 id="dv3-overview-title" class="dash-section__title" tabindex="-1" autofocus>
          Ihre Übersicht anpassen
        </h2>
        <DraftState changed={state.changed} />
      </div>
      <div class="dash-editbar__actions">
        <button type="submit" class="dash-button dash-button--ghost" name="op" value="reset" hx-post={EDIT}>
          Auf Standard zurücksetzen
        </button>
        <a class="dash-button dash-button--outline" href={`${BASE}?status=verworfen`}>
          Abbrechen
        </a>
        <button
          type="submit"
          class="dash-button dash-button--primary"
          formaction={`${EDIT}/save`}
          hx-post={`${EDIT}/save`}
          hx-target="#dv3-overview"
          hx-select="#dv3-overview"
          hx-select-oob="#dv3-status:innerHTML"
          hx-swap="outerHTML"
          hx-push-url={BASE}
        >
          Speichern
        </button>
      </div>
    </div>

    <div class="dv3-editor__options">
      <p class="dv3-help">
        Ziehen Sie Widgets an ihrem Griff ⠿ an eine andere Stelle oder auf „Hier ablegen zum Entfernen“. Position und
        Einstellungen gibt es auch im Feld „…“ an jedem Widget. Jedes Widget hat eine feste Größe, Spalten × Reihen: S 3 × 2,
        M 6 × 4, L 12 × 6. Die Widgets füllen das Raster der Reihe nach, jedes am ersten freien Platz.
      </p>
      <PreviewSwitch preview={state.preview} />
    </div>

    <Workspace cards={cards} draft={state.draft} />
    <Drawer />
  </form>
);

// ---- page ----

export const DashboardPage = ({
  cards,
  message,
  edit,
}: {
  cards: ReadonlyArray<JSX.Node>;
  /** for the live region: "Gespeichert." after the editor */
  message?: string | undefined;
  edit?: EditorState | undefined;
}) => (
  <Layout title={edit ? "Übersicht anpassen (v3)" : "Startseite (v3)"} current={nav} head={assets.head}>
    <main class="page page--wide dash" lang="de">
      <h1 class="dash__greeting">
        Hallo Max Mustermann,
        <br />
        willkommen in Ihrer E-Mobilitätsverwaltung
      </h1>
      <div id="dv3-status" class="dash-status" role="status" aria-live="polite">
        {message}
      </div>
      {edit ? (
        <section id="dv3-overview" class="dash-section dash-section--edit" aria-labelledby="dv3-overview-title">
          <Editor cards={cards} state={edit} />
        </section>
      ) : (
        <ViewSection cards={cards} />
      )}
    </main>
  </Layout>
);

/** the answer to a change in the editor: the workspace, the draft state and the status message (out of band) */
export const EditorChanged = ({ cards, state, message }: { cards: ReadonlyArray<JSX.Node>; state: EditorState; message: string }) => (
  <>
    <Workspace cards={cards} draft={state.draft} focus={state.focus} />
    <DraftState changed={state.changed} swap />
    <div id="dv3-status" hx-swap-oob="innerHTML">
      {message}
    </div>
  </>
);

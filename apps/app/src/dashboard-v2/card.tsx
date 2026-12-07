/**
 * A widget instance on the page: its card (title, info, settings) around its content. The
 * same card shows on the dashboard and in the editor.
 *
 * Its width goes in two custom properties, both computed by core/grid.ts: --cols on the wide
 * grid (12) and --cols-n on the narrow one (6, the stored width capped at 6). The CSS only
 * picks one; CSS grid's auto-placement then does exactly what grid.ts computes.
 *
 * On the dashboard, a setting (period, variant) posts at once and htmx swaps in the card drawn
 * anew. In the editor the content is a preview (inert) and the card carries its part of the
 * draft as hidden form fields, in page order (see views.tsx). With the pointer it is moved by
 * its handle ⠿ and resized by its right edge (client/editor.ts); with the keyboard its panel
 * "…" does both (width and position as steppers and number fields) and removes it.
 */

import { Effect } from "effect";
import { settingsOf, type StoredWidget } from "./core/config.js";
import { GRID, MAX_COLUMNS, spanOn } from "./core/grid.js";
import { registry } from "./widgets/catalog.js";
import type { DashboardData } from "./widgets/data.js";
import type { SettingDefinition, WidgetDefinition } from "./widgets/registry.js";

export const BASE = "/dashboard-v2" as const;
export const EDIT = `${BASE}/edit` as const;

export const cardId = (id: string) => `dv2-w-${id}`;
export const menuButtonId = (id: string) => `dv2-w-${id}-menu-button`;
/** the card alone, drawn with the page's temporary settings (GET, see routes.tsx) */
export const widgetAction = (id: string) => `${BASE}/widgets/${encodeURIComponent(id)}`;

/** a temporary setting in the page's URL: `?<id>.<key>=<value>`, e.g. `?w-3f9a.period=vorjahr` */
export const paramName = (id: string, key: string) => `${id}.${key}`;
export const viewUrl = (params: URLSearchParams) => (params.size > 0 ? `${BASE}?${params}` : BASE);
const without = (params: URLSearchParams, keep: (name: string) => boolean) =>
  new URLSearchParams([...params].filter(([name]) => keep(name)));

type Definition = WidgetDefinition<DashboardData>;

/** "Gesamtkosten (Kennzahl)" where two types share a title, else the title */
export const nameOf = (d: Definition) => {
  const kind = { kpi: "Kennzahl", bars: "Diagramm", donut: "Diagramm", status: "Status", table: "Tabelle" }[d.kind];
  return registry.definitions.some((o) => o !== d && o.title === d.title) ? `${d.title} (${kind})` : d.title;
};

export const widthStyle = (columns: number) => `--cols: ${spanOn(columns, GRID.wide)}; --cols-n: ${spanOn(columns, GRID.narrow)}`;

// ---- settings on the dashboard: temporary ----

export interface ViewProps {
  /** the page's temporary settings, of all widgets (`<id>.<key>`): forms carry them along */
  readonly params: URLSearchParams;
}

/**
 * A setting on the dashboard changes what is shown, not what is stored: it goes into the page's
 * URL (back button and shared links keep it, a reload too), and the card is drawn with it.
 * With htmx the card alone is fetched and the URL updated; without, the form loads the page
 * with every temporary setting (the hidden fields) plus this one.
 */
const SettingControl = ({
  widget,
  name,
  definition,
  setting,
  value,
  params,
}: {
  widget: StoredWidget;
  name: string;
  definition: Definition;
  setting: SettingDefinition;
  value: string;
  params: URLSearchParams;
}) => {
  const field = paramName(widget.id, name);
  const swap = {
    method: "get",
    action: BASE,
    "hx-get": widgetAction(widget.id),
    "hx-target": `#${cardId(widget.id)}`,
    "hx-swap": "outerHTML",
  };
  const others = [...without(params, (n) => n !== field)].map(([n, v]) => <input type="hidden" name={n} value={v} />);
  if (setting.control === "switch") {
    return (
      <form class="segmented" role="group" aria-label={`${nameOf(definition)}: ${setting.label}`} {...swap}>
        {others}
        {setting.options.map((o) => (
          <button type="submit" class="segmented__option" name={field} value={o.value} aria-pressed={String(o.value === value)}>
            {o.label}
          </button>
        ))}
      </form>
    );
  }
  const id = `${cardId(widget.id)}-${name}`;
  return (
    <form class="widget__period-form" hx-trigger="change" {...swap}>
      {others}
      <label for={id} class="visually-hidden">
        {setting.label} für {nameOf(definition)}
      </label>
      <select id={id} name={field} class="widget__period-select">
        {setting.options.map((o) => (
          <option value={o.value} selected={o.value === value}>
            {o.label}
          </option>
        ))}
      </select>
      <noscript>
        <button type="submit" class="widget__period-submit">
          Anzeigen
        </button>
      </noscript>
    </form>
  );
};

const Info = ({ widget, definition }: { widget: StoredWidget; definition: Definition }) => (
  <>
    <button type="button" class="widget__info" popovertarget={`${cardId(widget.id)}-info`} aria-label={`Info zu ${nameOf(definition)}`}>
      i
    </button>
    <span id={`${cardId(widget.id)}-info`} class="widget__tip" popover>
      {definition.description}
    </span>
  </>
);

/**
 * The settings row. On the dashboard: selects and switches (temporary, see SettingControl). A
 * widget without a period shows its time label. In the editor only the chosen values, as text
 * (they are set in the card's panel).
 */
const Settings = ({
  widget,
  definition,
  edit,
  view,
}: {
  widget: StoredWidget;
  definition: Definition;
  edit: boolean;
  view: ViewProps;
}) => {
  const values = settingsOf(registry.specs.get(definition.type)!, widget);
  const entries = Object.entries(definition.settings);
  const label = (name: string, setting: SettingDefinition) => setting.options.find((o) => o.value === values[name])?.label;
  if (edit) {
    const texts = entries.map(([name, setting]) => label(name, setting));
    return (
      <div class="widget__sub">
        <p class="widget__period">{(texts.length > 0 ? texts : [definition.timeLabel ?? ""]).join(" · ")}</p>
      </div>
    );
  }
  return (
    <div class="widget__sub">
      {entries.some(([, s]) => s.control === "select") ? null : <p class="widget__period">{definition.timeLabel ?? ""}</p>}
      {entries.map(([name, setting]) => (
        <SettingControl
          widget={widget}
          name={name}
          definition={definition}
          setting={setting}
          value={values[name] ?? ""}
          params={view.params}
        />
      ))}
    </div>
  );
};

// ---- editor: the panel "…" ----

export interface EditProps {
  readonly index: number;
  readonly count: number;
}

/**
 * The controls in a card's panel; their ids are where the focus goes back after a change. A
 * setting's control: `set-<key>` (a select) or `set-<key>-<value>` (a switch's button).
 */
export type Control =
  | "cols-dec"
  | "cols-input"
  | "cols-inc"
  | "pos-first"
  | "pos-dec"
  | "pos-input"
  | "pos-inc"
  | "pos-last"
  | `set-${string}`;
export const controlId = (id: string, control: Control) => `${cardId(id)}-${control}`;
export const panelId = (id: string) => `${cardId(id)}-panel`;

/**
 * A button naming the change it asks for (op, with the control it came from, so the focus can
 * come back to it). It posts itself with htmx (hx-post on the button, so its own name/value
 * go along), and without JavaScript it submits the editor form like any button.
 */
const OpButton = ({
  op,
  id,
  label,
  disabled,
  className = "dv2-step",
  children,
}: {
  op: string;
  id?: string;
  label: string;
  disabled?: boolean;
  className?: string;
  children: JSX.Node;
}) => (
  <button type="submit" id={id} class={className} name="op" value={op} hx-post={EDIT} aria-label={label} title={label} disabled={disabled || undefined}>
    {children}
  </button>
);

/**
 * A number the user can type: committed on Enter or when it loses focus (client/editor.ts
 * posts `data-op`; the server reads the field named here). Without JavaScript: "Übernehmen".
 * No min/max on the input: those would make the whole editor form invalid and block every
 * other change while the field is out of range; the server checks the value and says why.
 */
const NumberField = ({
  id,
  name,
  value,
  min,
  max,
  op,
  label,
}: {
  id: string;
  name: string;
  value: number;
  min: number;
  max: number;
  op: string;
  label: string;
}) => (
  <>
    <label for={id} class="visually-hidden">
      {label}
    </label>
    <input
      type="number"
      id={id}
      class="dv2-number"
      name={name}
      value={String(value)}
      inputmode="numeric"
      aria-describedby={`${id}-range`}
      data-op={op}
    />
    <span id={`${id}-range`} hidden>{`${min} bis ${max}`}</span>
    <noscript>
      <button type="submit" class="dv2-apply" name="op" value={op}>
        Übernehmen
      </button>
    </noscript>
  </>
);

/**
 * The panel's settings: one control per declared setting (a select, or a switch of buttons),
 * drawn from the widget type's definition, so a new widget or setting needs no editor code.
 * A change goes into the draft like a move (op `setting:<id>:<key>[:<value>]`) and the card's
 * content is drawn with it at once; "Speichern" stores it.
 */
const PanelSettings = ({ widget, definition }: { widget: StoredWidget; definition: Definition }) => {
  const entries = Object.entries(definition.settings);
  if (entries.length === 0) return null;
  const values = settingsOf(registry.specs.get(definition.type)!, widget);
  const id = widget.id;
  return (
    <fieldset class="dv2-field">
      <legend>Einstellungen</legend>
      {entries.map(([key, setting]) => {
        const control = controlId(id, `set-${key}`);
        return setting.control === "select" ? (
          <div class="dv2-setting">
            <label for={control}>{setting.label}</label>
            <select id={control} class="dv2-select" name={`setting.${id}.${key}`} data-op={`setting:${id}:${key}`}>
              {setting.options.map((o) => (
                <option value={o.value} selected={o.value === values[key]}>
                  {o.label}
                </option>
              ))}
            </select>
            <noscript>
              <button type="submit" class="dv2-apply" name="op" value={`setting:${id}:${key}`}>
                Übernehmen
              </button>
            </noscript>
          </div>
        ) : (
          <div class="dv2-setting">
            <span id={`${control}-label`}>{setting.label}</span>
            <div class="segmented" role="group" aria-labelledby={`${control}-label`}>
              {setting.options.map((o) => (
                <button
                  type="submit"
                  id={controlId(id, `set-${key}-${o.value}`)}
                  class="segmented__option"
                  name="op"
                  value={`setting:${id}:${key}:${o.value}`}
                  hx-post={EDIT}
                  aria-pressed={String(o.value === values[key])}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </fieldset>
  );
};

/**
 * The card's panel (a non-modal popover under the "…" button; it holds number fields, so it
 * is a dialog, not a menu): width, position, settings, remove. It stays open after a change (the focus
 * comes back to the control used), so + can be pressed again and again.
 */
const EditPanel = ({ widget, definition, index, count }: EditProps & { widget: StoredWidget; definition: Definition }) => {
  const name = nameOf(definition);
  const { min, max } = definition.columns;
  const c = widget.columns;
  const id = widget.id;
  const resize = (to: number, control: Control) => `resize:${id}:${to}:${control}`;
  const move = (to: number, control: Control) => `move:${id}:${to}:${control}`;
  const titleId = `${panelId(id)}-title`;
  return (
    <>
      <button
        type="button"
        id={menuButtonId(id)}
        class="widget__menu-button"
        popovertarget={panelId(id)}
        aria-haspopup="dialog"
        aria-label={`${name} anpassen`}
      >
        …
      </button>
      <div id={panelId(id)} class="widget__panel" popover role="dialog" aria-labelledby={titleId}>
        <p id={titleId} class="widget__panel-title">
          {name}
        </p>

        <fieldset class="dv2-field">
          <legend>Breite</legend>
          <div class="dv2-stepper">
            <OpButton op={resize(c - 1, "cols-dec")} id={controlId(id, "cols-dec")} label="Eine Spalte schmaler" disabled={c <= min}>
              −
            </OpButton>
            <NumberField
              id={controlId(id, "cols-input")}
              name={`columns.${id}`}
              value={c}
              min={min}
              max={max}
              op={`setcolumns:${id}`}
              label={`Breite in Spalten, ${min} bis ${max}`}
            />
            <OpButton op={resize(c + 1, "cols-inc")} id={controlId(id, "cols-inc")} label="Eine Spalte breiter" disabled={c >= max}>
              +
            </OpButton>
            <span class="dv2-field__hint">{`von 12 · ${min}–${max}`}</span>
          </div>
        </fieldset>

        <fieldset class="dv2-field">
          <legend>Position</legend>
          <div class="dv2-stepper">
            <OpButton op={move(0, "pos-first")} id={controlId(id, "pos-first")} label="An den Anfang" disabled={index === 0}>
              ⇤
            </OpButton>
            <OpButton op={move(index - 1, "pos-dec")} id={controlId(id, "pos-dec")} label="Eine Position nach vorne" disabled={index === 0}>
              −
            </OpButton>
            <NumberField
              id={controlId(id, "pos-input")}
              name={`position.${id}`}
              value={index + 1}
              min={1}
              max={count}
              op={`setposition:${id}`}
              label={`Position, 1 bis ${count}`}
            />
            <OpButton op={move(index + 1, "pos-inc")} id={controlId(id, "pos-inc")} label="Eine Position nach hinten" disabled={index === count - 1}>
              +
            </OpButton>
            <OpButton op={move(count - 1, "pos-last")} id={controlId(id, "pos-last")} label="Ans Ende" disabled={index === count - 1}>
              ⇥
            </OpButton>
            <span class="dv2-field__hint">{`von ${count}`}</span>
          </div>
        </fieldset>

        <PanelSettings widget={widget} definition={definition} />

        <div class="widget__panel-footer">
          <OpButton op={`remove:${id}`} label={`${name} entfernen`} className="dv2-remove">
            Widget entfernen
          </OpButton>
        </div>
      </div>
    </>
  );
};

// ---- the card ----

export const WidgetCard = ({
  widget,
  definition,
  body,
  edit,
  view,
}: {
  widget: StoredWidget;
  definition: Definition;
  body: JSX.Node;
  edit?: EditProps | undefined;
  /** on the dashboard: the page's temporary settings (default: none) */
  view?: ViewProps | undefined;
}) => {
  const titleId = `${cardId(widget.id)}-title`;
  return (
    <section
      id={cardId(widget.id)}
      class={`widget widget--${definition.kind}`}
      style={widthStyle(widget.columns)}
      aria-labelledby={titleId}
      data-widget={widget.id}
      data-min={edit ? String(definition.columns.min) : undefined}
      data-max={edit ? String(Math.min(definition.columns.max, MAX_COLUMNS)) : undefined}
    >
      {edit ? (
        <>
          {/* its part of the draft, in page order */}
          <input type="hidden" name="w.id" value={widget.id} />
          <input type="hidden" name="w.type" value={widget.type} />
          <input type="hidden" name="w.columns" value={String(widget.columns)} />
          <input type="hidden" name="w.settings" value={JSON.stringify(widget.settings)} />
        </>
      ) : null}
      <header class="widget__header">
        {edit ? (
          // pointer only: the panel does the same with the keyboard
          <span class="widget__handle" aria-hidden="true" title="Ziehen, um das Widget zu verschieben">
            ⠿
          </span>
        ) : null}
        <h3 class="widget__title">
          <span id={titleId}>{definition.title}</span> <Info widget={widget} definition={definition} />
        </h3>
        {/* edit mode only: on the dashboard the page is changed through "Widgets anpassen" alone */}
        {edit ? (
          <>
            <span class="widget__width" aria-hidden="true">
              {`${widget.columns} / 12`}
            </span>
            <EditPanel widget={widget} definition={definition} {...edit} />
          </>
        ) : null}
      </header>
      <Settings
        widget={widget}
        definition={definition}
        edit={edit !== undefined}
        view={view ?? { params: new URLSearchParams() }}
      />
      <div class="widget__body" inert={edit ? true : undefined}>
        {body}
      </div>
      {edit && definition.columns.min < definition.columns.max ? (
        // pointer only: the panel's width field does the same with the keyboard
        <span class="widget__resize" aria-hidden="true" title="Ziehen, um die Breite zu ändern"></span>
      ) : null}
    </section>
  );
};

/**
 * A widget with its content loaded, drawn with the settings it is given (on the dashboard:
 * the stored ones with the temporary ones on top). An unknown type: nothing, `repair` drops
 * those before.
 */
export const renderWidget = (
  widget: StoredWidget,
  mode: { readonly edit?: EditProps; readonly view?: ViewProps } = {},
): Effect.Effect<JSX.Node, never, DashboardData> => {
  const definition = registry.byType(widget.type);
  if (!definition) return Effect.succeed(null);
  const settings = settingsOf(registry.specs.get(widget.type)!, widget);
  return definition
    .render(settings)
    .pipe(Effect.map((body) => <WidgetCard widget={widget} definition={definition} body={body} edit={mode.edit} view={mode.view} />));
};

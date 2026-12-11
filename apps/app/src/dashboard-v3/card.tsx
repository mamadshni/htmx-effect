/**
 * A widget on the page: a card of its fixed size with the widget's route in an iframe.
 *
 * The card belongs to the dashboard (width, height, shadow, a spinner while the widget loads);
 * everything inside the iframe belongs to the widget route (title, its selects, its content).
 * The spinner sits behind the iframe, which is transparent until the widget's document paints,
 * so it shows exactly while the widget loads (an iframe's own children are never rendered).
 *
 * Its box: --cols (of 12; CSS caps it at 6 on the narrow grid) and --rows (the grid's
 * rows have a fixed height), all from its size (core/grid.ts); CSS grid places it.
 *
 * In the editor the card gets a bar above the iframe (handle ⠿, title, size, panel "…") and
 * carries its part of the draft as hidden fields, in page order (views.tsx). The iframe is a
 * preview there: inert, and kept across the editor's swaps (hx-preserve, keyed by its href) so
 * an unchanged widget does not load again after every change.
 */

import { type ResolvedWidget } from "./core/config.js";
import { GRID, rowsOf, type Size, sizeLabel, spanOn } from "./core/grid.js";
import { EDIT } from "./paths.js";
import { nameOf } from "./widgets/catalog.js";
import type { DashboardData } from "./widgets/data.js";
import type { Param, WidgetRoute } from "./widgets/registry.js";

type Route = WidgetRoute<DashboardData>;

export const cardId = (id: string) => `dv3-w-${id}`;
export const menuButtonId = (id: string) => `dv3-w-${id}-menu-button`;
export const panelId = (id: string) => `${cardId(id)}-panel`;

/** the controls in a card's panel; their ids are where the focus goes back after a change */
export type Control = "pos-first" | "pos-dec" | "pos-input" | "pos-inc" | "pos-last" | `param-${string}`;
export const controlId = (id: string, control: Control) => `${cardId(id)}-${control}`;

/** its box on the grid: columns on the wide and the narrow grid, rows on both */
export const sizeStyle = (size: Size) =>
  `--cols: ${spanOn(size, GRID.wide)}; --rows: ${rowsOf(size)}`;

/** "S · 3 × 2" (columns × rows) */
export const sizeText = (size: Size) => `${sizeLabel(size)} · ${spanOn(size, GRID.wide)} × ${rowsOf(size)}`;

/** a short stable hash, so an iframe's id changes exactly when its href does */
const hash = (text: string) => {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
};

const Frame = ({ widget, route, edit }: { widget: ResolvedWidget; route: Route; edit: boolean }) => (
  <div class="dv3-frame" inert={edit ? true : undefined}>
    <span class="dv3-spinner" aria-hidden="true"></span>
    <iframe
      id={edit ? `dv3-f-${widget.id}-${hash(widget.href)}` : undefined}
      src={widget.href}
      title={nameOf(route)}
      loading="lazy"
      hx-preserve={edit ? "true" : undefined}
    ></iframe>
  </div>
);

/** a widget on the dashboard */
export const ViewCard = ({ widget, route }: { widget: ResolvedWidget; route: Route }) => (
  <div id={cardId(widget.id)} class="dv3-card" data-size={widget.size} style={sizeStyle(widget.size)}>
    <Frame widget={widget} route={route} edit={false} />
  </div>
);

// ---- editor: the panel "…" ----

/**
 * A button naming the change it asks for (op, with the control it came from, so the focus can
 * come back to it). It posts itself with htmx, and without JavaScript submits the editor form.
 */
const OpButton = ({
  op,
  id,
  label,
  disabled,
  className = "dv3-step",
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
 * The position as a number to type: committed on Enter or when it loses focus (client/editor.ts
 * posts `data-op`). No min/max on the input: they would make the whole editor form invalid; the
 * server checks the value and says why.
 */
const PositionField = ({ id, index, count }: { id: string; index: number; count: number }) => {
  const input = controlId(id, "pos-input");
  return (
    <>
      <label for={input} class="visually-hidden">
        {`Position, 1 bis ${count}`}
      </label>
      <input type="number" id={input} class="dv3-number" name={`position.${id}`} value={String(index + 1)} inputmode="numeric" data-op={`setposition:${id}`} />
      <noscript>
        <button type="submit" class="dv3-apply" name="op" value={`setposition:${id}`}>
          Übernehmen
        </button>
      </noscript>
    </>
  );
};

/**
 * The widget's settings: one select per param of its route, drawn from the registry, so a new
 * widget or param needs no editor code. A change rebuilds the widget's href in the draft
 * (op `param:<id>:<key>`); "Speichern" stores it.
 */
const PanelParams = ({ widget, route }: { widget: ResolvedWidget; route: Route }) => {
  const entries: ReadonlyArray<[string, Param]> = Object.entries(route.params);
  if (entries.length === 0) return null;
  const id = widget.id;
  return (
    <fieldset class="dv3-field">
      <legend>Einstellungen</legend>
      {entries.map(([key, p]) => {
        const control = controlId(id, `param-${key}`);
        return (
          <div class="dv3-setting">
            <label for={control}>{p.label}</label>
            <select id={control} class="dv3-select" name={`param.${id}.${key}`} data-op={`param:${id}:${key}`}>
              {p.options.map((o) => (
                <option value={o} selected={o === widget.values[key]}>
                  {p.labels[o] ?? o}
                </option>
              ))}
            </select>
            <noscript>
              <button type="submit" class="dv3-apply" name="op" value={`param:${id}:${key}`}>
                Übernehmen
              </button>
            </noscript>
          </div>
        );
      })}
    </fieldset>
  );
};

/**
 * The card's panel (a non-modal popover under "…"; it holds a number field, so a dialog, not a
 * menu): position, settings, remove. No width: the size is the widget's own. It stays open
 * after a change, the focus back on the control used.
 */
const EditPanel = ({ widget, route, index, count }: { widget: ResolvedWidget; route: Route; index: number; count: number }) => {
  const id = widget.id;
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
        aria-label={`${nameOf(route)} anpassen`}
      >
        …
      </button>
      <div id={panelId(id)} class="widget__panel" popover role="dialog" aria-labelledby={titleId}>
        <p id={titleId} class="widget__panel-title">
          {nameOf(route)}
        </p>
        <p class="dv3-field__hint">{`Größe ${sizeText(widget.size)}`}</p>

        <fieldset class="dv3-field">
          <legend>Position</legend>
          <div class="dv3-stepper">
            <OpButton op={move(0, "pos-first")} id={controlId(id, "pos-first")} label="An den Anfang" disabled={index === 0}>
              ⇤
            </OpButton>
            <OpButton op={move(index - 1, "pos-dec")} id={controlId(id, "pos-dec")} label="Eine Position nach vorne" disabled={index === 0}>
              −
            </OpButton>
            <PositionField id={id} index={index} count={count} />
            <OpButton op={move(index + 1, "pos-inc")} id={controlId(id, "pos-inc")} label="Eine Position nach hinten" disabled={index === count - 1}>
              +
            </OpButton>
            <OpButton op={move(count - 1, "pos-last")} id={controlId(id, "pos-last")} label="Ans Ende" disabled={index === count - 1}>
              ⇥
            </OpButton>
            <span class="dv3-field__hint">{`von ${count}`}</span>
          </div>
        </fieldset>

        <PanelParams widget={widget} route={route} />

        <div class="widget__panel-footer">
          <OpButton op={`remove:${id}`} label={`${nameOf(route)} entfernen`} className="dv3-remove">
            Widget entfernen
          </OpButton>
        </div>
      </div>
    </>
  );
};

/** a widget in the editor: its bar, its preview and its part of the draft */
export const EditCard = ({ widget, route, index, count }: { widget: ResolvedWidget; route: Route; index: number; count: number }) => {
  const titleId = `${cardId(widget.id)}-title`;
  return (
    <section
      id={cardId(widget.id)}
      class="dv3-card dv3-card--edit"
      data-size={widget.size}
      style={sizeStyle(widget.size)}
      aria-labelledby={titleId}
      data-widget={widget.id}
    >
      {/* its part of the draft, in page order: id, href, size */}
      <input type="hidden" name="w.id" value={widget.id} />
      <input type="hidden" name="w.href" value={widget.href} />
      <input type="hidden" name="w.size" value={widget.size} />
      <header class="dv3-card__bar">
        {/* pointer only: the panel does the same with the keyboard */}
        <span class="widget__handle" aria-hidden="true" title="Ziehen, um das Widget zu verschieben">
          ⠿
        </span>
        <h3 id={titleId} class="dv3-card__title">
          {nameOf(route)}
        </h3>
        <span class="dv3-size" title={sizeText(widget.size)}>
          {sizeLabel(widget.size)}
        </span>
        <EditPanel widget={widget} route={route} index={index} count={count} />
      </header>
      <Frame widget={widget} route={route} edit={true} />
    </section>
  );
};

/**
 * A widget on the page: its card (title, info, menu, period select, variant switch) around its
 * body, which is drawn from DashboardData. The same card shows on the start page and in the
 * editor; in the editor its content is inert and the menu holds the editing actions.
 *
 * Period and variant are the widget's settings, stored with the layout: changing one posts it
 * (POST /dashboard/widgets/:id/settings) and htmx swaps in the widget drawn anew.
 */

import { Clock, Effect } from "effect";
import { BarChart, Donut, formatNumber, type Segment } from "./charts.js";
import { type Kind, timeOf, type Widget, widgets } from "./catalog.js";
import { DashboardData, type MonthlyMetric, type StationState } from "./data.js";
import { type Placement, type Size, settingOf, sizeName } from "./layout.js";
import type { Position } from "./positions.js";
import {
  comparisonOf,
  daysOf,
  isMonthPeriod,
  isPeriod,
  type MonthPeriod,
  monthsOf,
  type PeriodId,
  periodLabel,
} from "./periods.js";

export const DASHBOARD = "/dashboard" as const;
export const EDIT = "/dashboard/edit" as const;

export const widgetElementId = (id: string) => `widget-${id}`;
export const menuButtonId = (id: string) => `widget-${id}-menu-button`;
export const settingsAction = (id: string) => `${DASHBOARD}/widgets/${id}/settings`;

const kindName: Record<Kind, string> = {
  kpi: "Kennzahl",
  bars: "Diagramm",
  donut: "Diagramm",
  status: "Status",
  table: "Tabelle",
};

/** "Gesamtkosten (Kennzahl)" where two widgets share a title, else the title */
export const nameOf = (widget: Widget) =>
  widgets.some((w) => w !== widget && w.title === widget.title) ? `${widget.title} (${kindName[widget.kind]})` : widget.title;

const colors = {
  teal: "var(--dash-teal)",
  mustard: "var(--dash-mustard)",
  orange: "var(--dash-orange)",
  navy: "var(--dash-navy)",
  blue: "var(--dash-blue)",
  grey: "var(--dash-grey)",
};

const today = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms)));

// ---- bodies ----

const Kpi = ({ value, unit, change, compared }: { value: number; unit: string; change: number; compared: string }) => (
  <div class="kpi">
    <p class="kpi__value">
      {formatNumber(value)} {unit}
    </p>
    <p class={`kpi__change kpi__change--${change >= 0 ? "up" : "down"}`}>
      <span class="kpi__arrow" aria-hidden="true">
        {change >= 0 ? "↗" : "↘"}
      </span>
      <strong>
        {change >= 0 ? "+" : "−"}
        {formatNumber(Math.abs(change), 1)} %
      </strong>{" "}
      {compared}
    </p>
  </div>
);

const sum = (points: ReadonlyArray<{ readonly value: number }>) => points.reduce((total, p) => total + p.value, 0);

/** a KPI over a period: the sum of the metrics, and the change from the period it is compared with, in % */
const kpiOf = (metrics: ReadonlyArray<MonthlyMetric>, period: MonthPeriod) =>
  Effect.gen(function* () {
    const data = yield* DashboardData;
    const now = yield* today;
    const comparison = comparisonOf(period, now);
    const total = (months: Parameters<DashboardData["Service"]["monthly"]>[1]) =>
      Effect.forEach(metrics, (m) => data.monthly(m, months)).pipe(Effect.map((series) => sum(series.flat())));
    const [value, previous] = yield* Effect.all([total(monthsOf(period, now)), total(comparison.months)]);
    return { value, change: previous === 0 ? 0 : ((value - previous) / previous) * 100, compared: comparison.label };
  });

const stateLabels: Record<StationState, { readonly label: string; readonly color: string }> = {
  frei: { label: "frei", color: colors.teal },
  belegt: { label: "belegt", color: colors.blue },
  fehler: { label: "Fehler", color: colors.orange },
  "nicht-verfuegbar": { label: "nicht verfügbar", color: colors.grey },
  "nicht-erreichbar": { label: "nicht erreichbar", color: colors.mustard },
};

const Legend = ({ segments }: { segments: ReadonlyArray<Segment> }) => (
  <ul class="legend">
    {segments.map((s) => (
      <li>
        <span class="legend__value">{formatNumber(s.value)}</span>
        <span class="legend__label">
          <span class="legend__dot" style={`background: ${s.color}`} aria-hidden="true"></span>
          {s.label}
        </span>
      </li>
    ))}
  </ul>
);

const durationText = (minutes: number) => `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;

const time = (date: Date) =>
  date.toLocaleString("de-AT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });

/** a table that scrolls sideways inside its card when it is wider */
const Table = ({ caption, head, rows }: { caption: string; head: ReadonlyArray<string>; rows: ReadonlyArray<ReadonlyArray<JSX.Node>> }) => (
  <div class="widget-table table-scroll">
    <table class="dash-table">
      <caption class="visually-hidden">{caption}</caption>
      <thead>
        <tr>
          {head.map((h) => (
            <th scope="col">{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr>
            {row.map((cell) => (
              <td>{cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
);

const badge = (status: string) => (
  <span class={`dash-badge dash-badge--${status === "Fehler" ? "error" : status === "lädt" ? "ok" : "done"}`}>{status}</span>
);

/** the widget's content with its settings */
const body = (widget: Widget, placement: Placement): Effect.Effect<JSX.Node, never, DashboardData> =>
  Effect.gen(function* () {
    const data = yield* DashboardData;
    const now = yield* today;
    const variant = settingOf(widget, placement, "variant");
    const variantLabel = widget.variants.find((v) => v.id === variant)?.label;
    const chosen = settingOf(widget, placement, "period");
    const period: PeriodId | undefined = isPeriod(chosen) ? chosen : undefined;
    const months = period && isMonthPeriod(period) ? monthsOf(period, now) : [];
    const monthPeriod = period && isMonthPeriod(period) ? period : "aktueller-monat";
    const days = period && !isMonthPeriod(period) ? daysOf(period) : 30;

    switch (widget.id) {
      case "kpi-gesamtkosten": {
        const kpi = yield* kpiOf(["ladekosten", "betriebskosten"], monthPeriod);
        return <Kpi unit="EUR" {...kpi} />;
      }
      case "kpi-energiekosten":
        return <Kpi unit="EUR" {...yield* kpiOf(["energiekosten"], monthPeriod)} />;
      case "kpi-lademenge":
        return <Kpi unit="kWh" {...yield* kpiOf(["energie"], monthPeriod)} />;
      case "gesamtkosten": {
        const points = yield* data.monthly(variant === "betriebskosten" ? "betriebskosten" : "ladekosten", months);
        return <BarChart id={widget.id} points={points} unit="€" color={colors.teal} caption={`${variantLabel} pro Monat`} />;
      }
      case "kostenvergleich": {
        const points = yield* data.costPerKwh(months[0]?.year ?? now.getFullYear());
        return <BarChart id={widget.id} points={points} unit="€" digits={2} color={colors.orange} caption="Kosten pro kWh" />;
      }
      case "ladungen": {
        const points = yield* data.monthly(variant === "dc" ? "ladungen-dc" : "ladungen-ac", months);
        return <BarChart id={widget.id} points={points} unit="" color={colors.teal} caption={`Ladungen (${variantLabel}) pro Monat`} />;
      }
      case "geladene-energie": {
        const points = yield* data.monthly(variant === "pv" ? "energie-pv" : "energie", months);
        return (
          <BarChart id={widget.id} points={points} unit="kWh" color={colors.orange} caption={`Geladene Energie (${variantLabel}) pro Monat`} />
        );
      }
      case "stationsnutzung": {
        const points = yield* data.stationUsage(variant === "pv", days);
        return <BarChart id={widget.id} points={points} unit="Ladepunkte" color={colors.navy} caption="Ladepunkte nach Nutzungsdauer" />;
      }
      case "fahrzeugauslastung": {
        const points = yield* data.monthly("auslastung", months);
        return <BarChart id={widget.id} points={points} unit="%" color={colors.teal} caption="Auslastung pro Monat" />;
      }
      case "fahrleistung": {
        const points = yield* data.monthly("fahrleistung", months);
        return <BarChart id={widget.id} points={points} unit="km" color={colors.orange} caption="Gefahrene Kilometer pro Monat" />;
      }
      case "ladedauer": {
        const { averageMinutes, buckets } = yield* data.durations(days);
        const segments = buckets.map((b, i) => ({ ...b, color: [colors.teal, colors.navy, colors.orange][i]! }));
        return (
          <div class="donut-widget">
            <Donut segments={segments} center={durationText(averageMinutes)} caption="Ladevorgänge nach Dauer" />
            <Legend segments={segments} />
          </div>
        );
      }
      case "aktive-fahrzeuge": {
        const points = yield* data.vehicles(months[0] ?? { year: now.getFullYear(), month: now.getMonth() });
        const segments = points.map((p, i) => ({ ...p, color: [colors.navy, colors.grey, colors.mustard][i]! }));
        return (
          <div class="donut-widget">
            <Donut segments={segments} center={formatNumber(points[0]?.value ?? 0)} caption="Fahrzeuge" />
            <Legend segments={segments} />
          </div>
        );
      }
      case "stationsstatus": {
        const [states, updatedAt] = yield* Effect.all([data.stationStates, data.stationsUpdatedAt]);
        const segments = states.map((s) => ({ value: s.count, ...stateLabels[s.state] }));
        const total = states.reduce((all, s) => all + s.count, 0);
        const clock = updatedAt.toLocaleTimeString("de-AT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });
        return (
          <div class="status-widget">
            <Legend segments={segments} />
            <Donut segments={segments} center={formatNumber(total)} caption="Ladepunkte nach Status" />
            <p class="widget__note">Letzte Aktualisierung: {clock} Uhr</p>
          </div>
        );
      }
      case "letzte-ladevorgaenge": {
        const sessions = yield* data.recentSessions;
        return (
          <Table
            caption="Letzte Ladevorgänge"
            head={["Ladevorgang", "Status", "Ladestation", "Zugänglichkeit", "AC/DC", "Energie", "Fahrer*in"]}
            rows={sessions.map((s) => [
              s.id,
              badge(s.status),
              <>
                <strong>{s.station}</strong>
                <br />
                {s.address}
              </>,
              s.access,
              s.current,
              `${formatNumber(s.kwh, 1)} kWh`,
              s.driver,
            ])}
          />
        );
      }
      case "stoerungen": {
        const faults = yield* data.stationFaults;
        return faults.length === 0 ? (
          <p>Keine Störungen.</p>
        ) : (
          <Table
            caption="Ladepunkte mit Störung"
            head={["Ladepunkt", "Fehler", "Seit"]}
            rows={faults.map((f) => [
              <>
                <strong>{f.station}</strong>
                <br />
                {f.chargePoint}
              </>,
              f.error,
              time(f.since),
            ])}
          />
        );
      }
      default:
        return <p>Für dieses Widget gibt es noch keine Darstellung.</p>;
    }
  });

// ---- the card ----

/** its width; in edit mode also its cell, so it lines up with the grey cells behind it */
const placementStyle = (widget: Widget, size: Size, position?: Position) =>
  `--span: ${size}; --narrow-span: ${widget.narrowSpan}` + (position ? `; --row: ${position.row}; --column: ${position.column}` : "");

/** the hidden fields of a settings form */
const SettingFields = ({ name }: { name: string }) => <input type="hidden" name="key" value={name} />;

/** the period: a select that posts on change (a submit button without JavaScript) */
const PeriodSelect = ({ widget, value }: { widget: Widget; value: string }) => {
  const id = `widget-${widget.id}-period`;
  return (
    <form
      class="widget__period-form"
      method="post"
      action={settingsAction(widget.id)}
      hx-post={settingsAction(widget.id)}
      hx-trigger="change"
      hx-target={`#${widgetElementId(widget.id)}`}
      hx-swap="outerHTML"
    >
      <SettingFields name="period" />
      <label for={id} class="visually-hidden">
        Zeitraum für {nameOf(widget)}
      </label>
      <select id={id} name="value" class="widget__period-select">
        {widget.periods.map((p) => (
          <option value={p} selected={p === value}>
            {periodLabel[p]}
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

/** the variant: one submit button each, the current one pressed */
const VariantSwitch = ({ widget, value }: { widget: Widget; value: string }) => (
  <form
    class="segmented"
    role="group"
    aria-label={`${nameOf(widget)}: Ansicht`}
    method="post"
    action={settingsAction(widget.id)}
    hx-post={settingsAction(widget.id)}
    hx-target={`#${widgetElementId(widget.id)}`}
    hx-swap="outerHTML"
  >
    <SettingFields name="variant" />
    {widget.variants.map((v) => (
      <button
        type="submit"
        id={`widget-${widget.id}-variant-${v.id}`}
        class="segmented__option"
        name="value"
        value={v.id}
        aria-pressed={String(v.id === value)}
      >
        {v.label}
      </button>
    ))}
  </form>
);

const Info = ({ widget }: { widget: Widget }) => (
  <>
    <button
      type="button"
      class="widget__info"
      popovertarget={`widget-${widget.id}-info`}
      aria-label={`Info zu ${nameOf(widget)}`}
    >
      i
    </button>
    {/* a span: it sits in the heading */}
    <span id={`widget-${widget.id}-info`} class="widget__tip" popover>
      {widget.description}
    </span>
  </>
);

/** the "…" button and its menu ([popover][role="menu"]: the design system handles the keys) */
const Menu = ({ widget, children, autofocus }: { widget: Widget; children: JSX.Node; autofocus?: boolean | undefined }) => (
  <>
    <button
      type="button"
      id={menuButtonId(widget.id)}
      class="widget__menu-button"
      popovertarget={`widget-${widget.id}-menu`}
      aria-haspopup="menu"
      aria-label={`Aktionen für ${nameOf(widget)}`}
      autofocus={autofocus}
    >
      …
    </button>
    <div id={`widget-${widget.id}-menu`} class="widget__menu" popover role="menu" aria-label={`Aktionen für ${nameOf(widget)}`}>
      {children}
    </div>
  </>
);

/**
 * One menu item that posts a form (works without htmx: the server redirects back). The value
 * goes in a hidden input, not on the button: a plain menu item closes the menu on click and
 * focuses its opener, and that focusout makes htmx forget which button submitted the form.
 */
const PostItem = ({
  action,
  widget,
  name,
  value,
  role = "menuitem",
  checked,
  children,
}: {
  action: string;
  widget: string;
  name?: string;
  value?: string;
  role?: "menuitem" | "menuitemradio";
  checked?: boolean;
  children: JSX.Node;
}) => (
  <form method="post" action={action} hx-post={action}>
    <input type="hidden" name="widget" value={widget} />
    {name !== undefined && value !== undefined ? <input type="hidden" name={name} value={value} /> : null}
    <button
      type="submit"
      role={role}
      tabindex="-1"
      aria-checked={checked === undefined ? undefined : String(checked)}
    >
      {children}
    </button>
  </form>
);

const ViewMenu = ({ widget }: { widget: Widget }) => (
  <Menu widget={widget}>
    <a role="menuitem" tabindex="-1" href={EDIT}>
      Startseite anpassen
    </a>
    <form method="post" action={`${DASHBOARD}/remove`}>
      <input type="hidden" name="widget" value={widget.id} />
      <button type="submit" role="menuitem" tabindex="-1">
        Widget entfernen
      </button>
    </form>
  </Menu>
);

export interface EditProps {
  /** its cell on the 12-column grid (top left) */
  readonly position: Position;
  /** its place in the layout, and how many there are */
  readonly index: number;
  readonly count: number;
  /** focus its menu button after the swap (it was just changed) */
  readonly autofocus?: boolean;
}

const EditMenu = ({ widget, placement, index, count, autofocus }: EditProps & { widget: Widget; placement: Placement }) => {
  const move = `${EDIT}/move`;
  return (
    <Menu widget={widget} autofocus={autofocus}>
      {index > 0 ? (
        <>
          <PostItem action={move} widget={widget.id} name="index" value="0">
            An den Anfang
          </PostItem>
          <PostItem action={move} widget={widget.id} name="index" value={String(index - 1)}>
            Eine Position nach vorne
          </PostItem>
        </>
      ) : null}
      {index < count - 1 ? (
        <>
          <PostItem action={move} widget={widget.id} name="index" value={String(index + 1)}>
            Eine Position nach hinten
          </PostItem>
          <PostItem action={move} widget={widget.id} name="index" value={String(count - 1)}>
            Ans Ende
          </PostItem>
        </>
      ) : null}
      {widget.sizes.length > 1 ? (
        <>
          <div role="separator"></div>
          <div role="group" aria-label="Breite">
            {widget.sizes.map((size) => (
              <PostItem
                action={`${EDIT}/resize`}
                widget={widget.id}
                name="size"
                value={String(size)}
                role="menuitemradio"
                checked={size === placement.size}
              >
                Breite: {sizeName[size]}
              </PostItem>
            ))}
          </div>
        </>
      ) : null}
      <div role="separator"></div>
      <PostItem action={`${EDIT}/remove`} widget={widget.id}>
        Widget entfernen
      </PostItem>
    </Menu>
  );
};

/**
 * A widget's card: on the start page (`edit` absent) with its settings and a menu to leave or
 * change the page; in the editor with a drag handle and the editing menu.
 */
export const WidgetCard = ({
  widget,
  placement,
  body: content,
  edit,
}: {
  widget: Widget;
  placement: Placement;
  body: JSX.Node;
  edit?: EditProps | undefined;
}) => {
  const titleId = `widget-${widget.id}-title`;
  const period = settingOf(widget, placement, "period");
  const variant = settingOf(widget, placement, "variant");
  const periodText = isPeriod(period) ? periodLabel[period] : timeOf(widget);
  return (
    <section
      id={widgetElementId(widget.id)}
      class={`widget widget--${widget.kind}`}
      style={placementStyle(widget, placement.size, edit?.position)}
      aria-labelledby={titleId}
      data-widget={edit ? widget.id : undefined}
    >
      <header class="widget__header">
        {edit ? (
          // pointer only: the menu does the same with the keyboard
          <span class="widget__handle" aria-hidden="true" title="Ziehen, um das Widget zu verschieben">
            ⠿
          </span>
        ) : null}
        {/* the info button flows with the title text; the section is named by the text alone */}
        <h3 class="widget__title">
          <span id={titleId}>{widget.title}</span> <Info widget={widget} />
        </h3>
        {edit ? <EditMenu widget={widget} placement={placement} {...edit} /> : <ViewMenu widget={widget} />}
      </header>
      {/* in the editor the settings are a preview: nothing in them can be used */}
      <div class="widget__sub" inert={edit ? true : undefined}>
        {widget.periods.length > 1 && period ? (
          <PeriodSelect widget={widget} value={period} />
        ) : (
          <p class="widget__period">{periodText}</p>
        )}
        {variant ? <VariantSwitch widget={widget} value={variant} /> : null}
      </div>
      <div class="widget__body" inert={edit ? true : undefined}>
        {content}
      </div>
    </section>
  );
};

/** a widget with its content loaded */
export const renderWidget = (
  widget: Widget,
  placement: Placement,
  edit?: EditProps,
): Effect.Effect<JSX.Node, never, DashboardData> =>
  body(widget, placement).pipe(Effect.map((content) => <WidgetCard widget={widget} placement={placement} body={content} edit={edit} />));

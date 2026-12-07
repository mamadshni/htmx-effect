/**
 * The fleet manager's widget types: the product-specific part. Each definition says what the
 * widget is, how wide it may be, what can be set on it, and draws its content from
 * DashboardData. The same 15 widgets as /dashboard (v1), now with free widths in a range.
 *
 * Widths are columns of the 12-column grid. Ranges, not fixed sizes: a KPI 2–6, a chart 3–12,
 * a table 4–12 or 6–12; where its content would no longer be readable is the type's decision.
 */

import { Clock, Effect } from "effect";
import type { DashboardConfig, StoredWidget, WidgetShape } from "../core/config.js";
import { BarChart, Donut, formatNumber, type Segment } from "./charts.js";
import { DashboardData, type MonthlyMetric, type StationState } from "./data.js";
import { comparisonOf, daysOf, type MonthPeriod, monthsOf, type PeriodId, periodLabel, type YearMonth } from "./periods.js";
import { makeRegistry, type SettingDefinition, type SettingOption, type WidgetDefinition } from "./registry.js";
import type { DayPeriod, KpiPeriod, KpiSettings, SeriesPeriod, Widget, WidgetType, WidgetWith } from "./types.js";

/** a type's catalog entry, typed by its widget: its settings and render match widgets/types.ts */
type Definition<W extends WidgetShape = StoredWidget> = WidgetDefinition<DashboardData, W>;

/** one entry per widget type, no more, no less, each matching its settings in WidgetSettings */
type Catalog = { readonly [T in WidgetType]: Definition<Widget<T>> };

export const categories = [
  { id: "finanzen", label: "Finanzen" },
  { id: "ladevorgaenge", label: "Ladevorgänge" },
  { id: "ladestationen", label: "Ladestationen" },
  { id: "fuhrpark", label: "Fuhrpark" },
] as const;

// ---- settings ----

const period = <P extends PeriodId>(ids: ReadonlyArray<P>): SettingDefinition<P> => ({
  label: "Zeitraum",
  control: "select",
  options: ids.map((id) => ({ value: id, label: periodLabel[id] })),
});

const variant = <V extends string>(options: ReadonlyArray<SettingOption<V>>): SettingDefinition<V> => ({ label: "Ansicht", control: "switch", options });

const KPI_PERIODS = period<KpiPeriod>(["aktueller-monat", "vormonat", "aktuelles-jahr", "vorjahr"]);
const SERIES_PERIODS = period<SeriesPeriod>(["letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr"]);
const DAY_PERIODS = period<DayPeriod>(["letzte-30-tage", "letzte-7-tage", "letzte-90-tage"]);

const KPI_COLUMNS = { min: 2, max: 6, default: 4 };
const CHART_COLUMNS = { min: 3, max: 12, default: 4 };

const today = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms)));
const monthsFor = (period: MonthPeriod) => today.pipe(Effect.map((now) => monthsOf(period, now)));

const colors = {
  teal: "var(--dash-teal)",
  mustard: "var(--dash-mustard)",
  orange: "var(--dash-orange)",
  navy: "var(--dash-navy)",
  blue: "var(--dash-blue)",
  grey: "var(--dash-grey)",
};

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
const kpiOf = (metrics: ReadonlyArray<MonthlyMetric>, p: MonthPeriod) =>
  Effect.gen(function* () {
    const data = yield* DashboardData;
    const now = yield* today;
    const comparison = comparisonOf(p, now);
    const total = (months: ReadonlyArray<YearMonth>) =>
      Effect.forEach(metrics, (m) => data.monthly(m, months)).pipe(Effect.map((series) => sum(series.flat())));
    const [value, previous] = yield* Effect.all([total(monthsOf(p, now)), total(comparison.months)]);
    return { value, change: previous === 0 ? 0 : ((value - previous) / previous) * 100, compared: comparison.label };
  });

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

const stateLabels: Record<StationState, { readonly label: string; readonly color: string }> = {
  frei: { label: "frei", color: colors.teal },
  belegt: { label: "belegt", color: colors.blue },
  fehler: { label: "Fehler", color: colors.orange },
  "nicht-verfuegbar": { label: "nicht verfügbar", color: colors.grey },
  "nicht-erreichbar": { label: "nicht erreichbar", color: colors.mustard },
};

const durationText = (minutes: number) => `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} min`;

const time = (date: Date) =>
  date.toLocaleString("de-AT", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "Europe/Vienna" });

/** a bar chart of a monthly metric */
const monthlyBars =
  <S extends { readonly period: SeriesPeriod }>(id: string, metric: (s: S) => MonthlyMetric, unit: string, color: string, caption: (s: S) => string) =>
  (s: S) =>
    Effect.gen(function* () {
      const data = yield* DashboardData;
      const points = yield* data.monthly(metric(s), yield* monthsFor(s.period));
      return <BarChart id={id} points={points} unit={unit} color={color} caption={caption(s)} />;
    });

// ---- the widgets ----

const kpi = <T extends string>(
  d: Pick<Definition<WidgetWith<T, KpiSettings>>, "type" | "title" | "category" | "description">,
  metrics: ReadonlyArray<MonthlyMetric>,
  unit: string,
): Definition<WidgetWith<T, KpiSettings>> => ({
  ...d,
  kind: "kpi",
  columns: KPI_COLUMNS,
  settings: { period: KPI_PERIODS },
  render: (s) => kpiOf(metrics, s.period).pipe(Effect.map((k) => <Kpi unit={unit} {...k} />)),
});

export const widgets: Catalog = {
  "kpi-gesamtkosten": kpi(
    {
      type: "kpi-gesamtkosten",
      title: "Gesamtkosten",
      category: "finanzen",
      description: "Lade- und Betriebskosten aller Ladestationen im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    },
    ["ladekosten", "betriebskosten"],
    "EUR",
  ),
  "kpi-energiekosten": kpi(
    {
      type: "kpi-energiekosten",
      title: "Energiekosten",
      category: "finanzen",
      description: "Kosten der geladenen Energie im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    },
    ["energiekosten"],
    "EUR",
  ),
  "gesamtkosten": {
    type: "gesamtkosten",
    title: "Gesamtkosten",
    category: "finanzen",
    kind: "bars",
    description: "Kosten pro Monat, getrennt nach Ladekosten und Betriebskosten.",
    columns: CHART_COLUMNS,
    settings: {
      period: SERIES_PERIODS,
      variant: variant([
        { value: "ladekosten", label: "Ladekosten" },
        { value: "betriebskosten", label: "Betriebskosten" },
      ]),
    },
    render: monthlyBars(
      "gesamtkosten",
      (s) => (s.variant === "betriebskosten" ? "betriebskosten" : "ladekosten"),
      "€",
      colors.teal,
      (s) => `${s.variant === "betriebskosten" ? "Betriebskosten" : "Ladekosten"} pro Monat`,
    ),
  },
  "kostenvergleich": {
    type: "kostenvergleich",
    title: "Kostenvergleich",
    category: "finanzen",
    kind: "bars",
    description: "Durchschnittliche Kosten pro kWh an eigenen und an öffentlichen Ladestationen.",
    columns: CHART_COLUMNS,
    settings: { period: period(["aktuelles-jahr", "vorjahr"]) },
    render: (s) =>
      Effect.gen(function* () {
        const data = yield* DashboardData;
        const months = yield* monthsFor(s.period);
        const points = yield* data.costPerKwh(months[0]?.year ?? new Date().getFullYear());
        return <BarChart id="kostenvergleich" points={points} unit="€" digits={2} color={colors.orange} caption="Kosten pro kWh" />;
      }),
  },
  "kpi-lademenge": kpi(
    {
      type: "kpi-lademenge",
      title: "Lademenge",
      category: "ladevorgaenge",
      description: "Geladene Energie aller Fahrzeuge im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    },
    ["energie"],
    "kWh",
  ),
  "ladungen": {
    type: "ladungen",
    title: "Ladungen",
    category: "ladevorgaenge",
    kind: "bars",
    description: "Anzahl der Ladevorgänge pro Monat, an Wechselstrom (AC) oder Gleichstrom (DC).",
    columns: CHART_COLUMNS,
    settings: {
      period: SERIES_PERIODS,
      variant: variant([
        { value: "ac", label: "AC" },
        { value: "dc", label: "DC" },
      ]),
    },
    render: monthlyBars(
      "ladungen",
      (s) => (s.variant === "dc" ? "ladungen-dc" : "ladungen-ac"),
      "",
      colors.teal,
      (s) => `Ladungen (${s.variant === "dc" ? "DC" : "AC"}) pro Monat`,
    ),
  },
  "ladedauer": {
    type: "ladedauer",
    title: "Durchschnittliche Ladedauer",
    category: "ladevorgaenge",
    kind: "donut",
    description: "Wie lange Ladevorgänge dauern: der Durchschnitt und die Verteilung.",
    columns: CHART_COLUMNS,
    settings: { period: DAY_PERIODS },
    render: (s) =>
      Effect.gen(function* () {
        const { averageMinutes, buckets } = yield* (yield* DashboardData).durations(daysOf(s.period));
        const segments = buckets.map((b, i) => ({ ...b, color: [colors.teal, colors.navy, colors.orange][i]! }));
        return (
          <div class="donut-widget">
            <Donut segments={segments} center={durationText(averageMinutes)} caption="Ladevorgänge nach Dauer" />
            <Legend segments={segments} />
          </div>
        );
      }),
  },
  "geladene-energie": {
    type: "geladene-energie",
    title: "Geladene Energie",
    category: "ladevorgaenge",
    kind: "bars",
    description: "Geladene Energie pro Monat, gesamt oder nur aus Photovoltaik (PV).",
    columns: CHART_COLUMNS,
    settings: {
      period: SERIES_PERIODS,
      variant: variant([
        { value: "gesamt", label: "Gesamt" },
        { value: "pv", label: "PV" },
      ]),
    },
    render: monthlyBars(
      "geladene-energie",
      (s) => (s.variant === "pv" ? "energie-pv" : "energie"),
      "kWh",
      colors.orange,
      (s) => `Geladene Energie (${s.variant === "pv" ? "PV" : "Gesamt"}) pro Monat`,
    ),
  },
  "letzte-ladevorgaenge": {
    type: "letzte-ladevorgaenge",
    title: "Letzte Ladevorgänge",
    category: "ladevorgaenge",
    kind: "table",
    timeLabel: "Neueste zuerst",
    description: "Die neuesten Ladevorgänge aller Fahrzeuge mit Status, Ladestation und geladener Energie.",
    columns: { min: 6, max: 12, default: 12 },
    settings: {},
    render: () =>
      Effect.gen(function* () {
        const sessions = yield* (yield* DashboardData).recentSessions;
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
      }),
  },
  "stationsstatus": {
    type: "stationsstatus",
    title: "Aktueller Status Ihrer Ladestationen",
    category: "ladestationen",
    kind: "status",
    timeLabel: "Jetzt",
    description: "Wie viele Ladepunkte gerade frei, belegt, gestört oder nicht erreichbar sind.",
    columns: { min: 4, max: 12, default: 8 },
    settings: {},
    render: () =>
      Effect.gen(function* () {
        const data = yield* DashboardData;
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
      }),
  },
  "stationsnutzung": {
    type: "stationsnutzung",
    title: "Nutzung Ladestationen",
    category: "ladestationen",
    kind: "bars",
    description: "Ladepunkte nach Nutzungsdauer: leicht (unter 3 h), moderat (3–6 h), stark (über 6 h).",
    columns: CHART_COLUMNS,
    settings: {
      period: DAY_PERIODS,
      variant: variant([
        { value: "gesamt", label: "Gesamt" },
        { value: "pv", label: "PV" },
      ]),
    },
    render: (s) =>
      Effect.gen(function* () {
        const points = yield* (yield* DashboardData).stationUsage(s.variant === "pv", daysOf(s.period));
        return <BarChart id="stationsnutzung" points={points} unit="Ladepunkte" color={colors.navy} caption="Ladepunkte nach Nutzungsdauer" />;
      }),
  },
  "stoerungen": {
    type: "stoerungen",
    title: "Ladepunkte mit Störung",
    category: "ladestationen",
    kind: "table",
    timeLabel: "Jetzt",
    description: "Ladepunkte, die gerade eine Störung melden, mit Fehler und seit wann.",
    columns: { min: 4, max: 12, default: 6 },
    settings: {},
    render: () =>
      Effect.gen(function* () {
        const faults = yield* (yield* DashboardData).stationFaults;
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
      }),
  },
  "fahrzeugauslastung": {
    type: "fahrzeugauslastung",
    title: "Fahrzeugauslastung",
    category: "fuhrpark",
    kind: "bars",
    description: "Anteil der Arbeitstage, an denen die Fahrzeuge unterwegs waren, pro Monat.",
    columns: CHART_COLUMNS,
    settings: { period: SERIES_PERIODS },
    render: monthlyBars("fahrzeugauslastung", () => "auslastung", "%", colors.teal, () => "Auslastung pro Monat"),
  },
  "aktive-fahrzeuge": {
    type: "aktive-fahrzeuge",
    title: "Aktive Fahrzeuge",
    category: "fuhrpark",
    kind: "donut",
    description: "Fahrzeuge, die im gewählten Monat gefahren sind, stillstanden oder in Wartung waren.",
    columns: CHART_COLUMNS,
    settings: { period: period(["aktueller-monat", "vormonat"]) },
    render: (s) =>
      Effect.gen(function* () {
        const months = yield* monthsFor(s.period);
        const now = yield* today;
        const points = yield* (yield* DashboardData).vehicles(months[0] ?? { year: now.getFullYear(), month: now.getMonth() });
        const segments = points.map((p, i) => ({ ...p, color: [colors.navy, colors.grey, colors.mustard][i]! }));
        return (
          <div class="donut-widget">
            <Donut segments={segments} center={formatNumber(points[0]?.value ?? 0)} caption="Fahrzeuge" />
            <Legend segments={segments} />
          </div>
        );
      }),
  },
  "fahrleistung": {
    type: "fahrleistung",
    title: "Fahrleistung",
    category: "fuhrpark",
    kind: "bars",
    description: "Gefahrene Kilometer des ganzen Fuhrparks pro Monat.",
    columns: CHART_COLUMNS,
    settings: { period: SERIES_PERIODS },
    render: monthlyBars("fahrleistung", () => "fahrleistung", "km", colors.orange, () => "Gefahrene Kilometer pro Monat"),
  },
};

/** in catalog order (the drawer's order within a category) */
export const definitions: ReadonlyArray<Definition> = Object.values(widgets);

export const registry = makeRegistry(categories, definitions);

/**
 * What a new user sees. Widths that do not add up to 12 on purpose (5 + 5, then 7 + 5): the
 * page shows how the order and the widths alone decide the rows.
 */
const defaultWidgets: ReadonlyArray<Widget> = [
  { id: "w-kpi-gesamtkosten", type: "kpi-gesamtkosten", columns: 4, settings: {} },
  { id: "w-kpi-energiekosten", type: "kpi-energiekosten", columns: 4, settings: {} },
  { id: "w-kpi-lademenge", type: "kpi-lademenge", columns: 4, settings: {} },
  { id: "w-gesamtkosten", type: "gesamtkosten", columns: 5, settings: {} },
  { id: "w-geladene-energie", type: "geladene-energie", columns: 5, settings: {} },
  { id: "w-stationsstatus", type: "stationsstatus", columns: 7, settings: {} },
  { id: "w-ladungen", type: "ladungen", columns: 5, settings: {} },
  { id: "w-letzte-ladevorgaenge", type: "letzte-ladevorgaenge", columns: 12, settings: {} },
];

export const defaultConfig: DashboardConfig = { version: 1, widgets: defaultWidgets };

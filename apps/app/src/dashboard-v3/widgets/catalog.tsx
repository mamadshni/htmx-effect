/**
 * The catalog: one entry per widget route, with what is not stored per user: title,
 * description, category, its one fixed size, its params (query params, options and labels)
 * and how it draws its content from DashboardData. The same 15 widgets as v1 and v2.
 *
 * Default sizes, given to a widget when it is added (core/grid.ts, columns × rows): KPIs s (3 × 2), every chart,
 * donut and the station widgets m (6 × 4), the sessions table l (12 × 6). A chart needs more
 * height than 2 rows.
 */

import { Clock, Effect } from "effect";
import { arrange, type DashboardConfig } from "../core/config.js";
import { WIDGETS } from "../paths.js";
import { BarChart, Donut, formatNumber, type Segment } from "./charts.js";
import { DashboardData, type MonthlyMetric, type StationState } from "./data.js";
import { comparisonOf, daysOf, type MonthPeriod, monthsOf, type PeriodId, periodLabel, type YearMonth } from "./periods.js";
import { defineWidget, makeRegistry, param, type WidgetRoute } from "./registry.js";

const widget = defineWidget<DashboardData>();

export const categories = [
  { id: "finanzen", label: "Finanzen" },
  { id: "ladevorgaenge", label: "Ladevorgänge" },
  { id: "ladestationen", label: "Ladestationen" },
  { id: "fuhrpark", label: "Fuhrpark" },
] as const;

// ---- params ----

/** a period param over these periods; the first is the default */
const period = <const O extends readonly [PeriodId, ...Array<PeriodId>]>(...options: O) => param("Zeitraum", options, periodLabel);

const KPI_PERIOD = period("aktueller-monat", "vormonat", "aktuelles-jahr", "vorjahr");
const SERIES_PERIOD = period("letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr");
const DAY_PERIOD = period("letzte-30-tage", "letzte-7-tage", "letzte-90-tage");

const today = Clock.currentTimeMillis.pipe(Effect.map((ms) => new Date(ms)));
const monthsFor = (p: MonthPeriod) => today.pipe(Effect.map((now) => monthsOf(p, now)));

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
      {formatNumber(value)}
      {unit ? ` ${unit}` : ""}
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

/** a table that scrolls sideways inside its widget when it is wider */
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
const monthlyBars = (id: string, metric: MonthlyMetric, unit: string, color: string, caption: string, p: MonthPeriod) =>
  Effect.gen(function* () {
    const data = yield* DashboardData;
    const points = yield* data.monthly(metric, yield* monthsFor(p));
    return <BarChart id={id} points={points} unit={unit} color={color} caption={caption} />;
  });

/** a KPI widget: s by default, one period param */
const kpi = (metrics: ReadonlyArray<MonthlyMetric>, unit: string) =>
  ({
    kind: "kpi",
    defaultSize: "s",
    params: { period: KPI_PERIOD },
    render: (v: { readonly period: (typeof KPI_PERIOD)["options"][number] }) =>
      kpiOf(metrics, v.period).pipe(Effect.map((k) => <Kpi unit={unit} {...k} />)),
  }) as const;

// ---- the widgets ----

const widgets = [
  // Finanzen
  widget({
    name: "kpi-gesamtkosten",
    title: "Gesamtkosten",
    category: "finanzen",
    description: "Lade- und Betriebskosten aller Ladestationen im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    ...kpi(["ladekosten", "betriebskosten"], "EUR"),
  }),
  widget({
    name: "kpi-energiekosten",
    title: "Energiekosten",
    category: "finanzen",
    description: "Kosten der geladenen Energie im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    ...kpi(["energiekosten"], "EUR"),
  }),
  widget({
    name: "gesamtkosten",
    title: "Gesamtkosten",
    category: "finanzen",
    kind: "bars",
    defaultSize: "m",
    description: "Kosten pro Monat, getrennt nach Ladekosten und Betriebskosten.",
    params: {
      period: SERIES_PERIOD,
      mode: param("Ansicht", ["ladekosten", "betriebskosten"], { ladekosten: "Ladekosten", betriebskosten: "Betriebskosten" }),
    },
    render: (v) =>
      monthlyBars(
        "gesamtkosten",
        v.mode,
        "€",
        colors.teal,
        `${v.mode === "betriebskosten" ? "Betriebskosten" : "Ladekosten"} pro Monat`,
        v.period,
      ),
  }),
  widget({
    name: "kostenvergleich",
    title: "Kostenvergleich",
    category: "finanzen",
    kind: "bars",
    defaultSize: "m",
    description: "Durchschnittliche Kosten pro kWh an eigenen und an öffentlichen Ladestationen.",
    params: { period: period("aktuelles-jahr", "vorjahr") },
    render: (v) =>
      Effect.gen(function* () {
        const data = yield* DashboardData;
        const months = yield* monthsFor(v.period);
        const points = yield* data.costPerKwh(months[0]?.year ?? new Date().getFullYear());
        return <BarChart id="kostenvergleich" points={points} unit="€" digits={2} color={colors.orange} caption="Kosten pro kWh" />;
      }),
  }),

  // Ladevorgänge
  widget({
    name: "kpi-lademenge",
    title: "Lademenge",
    category: "ladevorgaenge",
    description: "Geladene Energie aller Fahrzeuge im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    ...kpi(["energie"], "kWh"),
  }),
  widget({
    name: "kpi-ladevorgaenge",
    title: "Ladevorgänge",
    category: "ladevorgaenge",
    description: "Anzahl der Ladevorgänge (AC und DC) im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
    ...kpi(["ladungen-ac", "ladungen-dc"], ""),
  }),
  widget({
    name: "ladungen",
    title: "Ladungen",
    category: "ladevorgaenge",
    kind: "bars",
    defaultSize: "m",
    description: "Anzahl der Ladevorgänge pro Monat, an Wechselstrom (AC) oder Gleichstrom (DC).",
    params: { period: SERIES_PERIOD, mode: param("Ansicht", ["ac", "dc"], { ac: "AC", dc: "DC" }) },
    render: (v) =>
      monthlyBars(
        "ladungen",
        v.mode === "dc" ? "ladungen-dc" : "ladungen-ac",
        "",
        colors.teal,
        `Ladungen (${v.mode === "dc" ? "DC" : "AC"}) pro Monat`,
        v.period,
      ),
  }),
  widget({
    name: "ladedauer",
    title: "Durchschnittliche Ladedauer",
    category: "ladevorgaenge",
    kind: "donut",
    defaultSize: "m",
    description: "Wie lange Ladevorgänge dauern: der Durchschnitt und die Verteilung.",
    params: { period: DAY_PERIOD },
    render: (v) =>
      Effect.gen(function* () {
        const { averageMinutes, buckets } = yield* (yield* DashboardData).durations(daysOf(v.period));
        const segments = buckets.map((b, i) => ({ ...b, color: [colors.teal, colors.navy, colors.orange][i]! }));
        return (
          <div class="donut-widget">
            <Donut segments={segments} center={durationText(averageMinutes)} caption="Ladevorgänge nach Dauer" />
            <Legend segments={segments} />
          </div>
        );
      }),
  }),
  widget({
    name: "geladene-energie",
    title: "Geladene Energie",
    category: "ladevorgaenge",
    kind: "bars",
    defaultSize: "m",
    description: "Geladene Energie pro Monat, gesamt oder nur aus Photovoltaik (PV).",
    params: { period: SERIES_PERIOD, mode: param("Ansicht", ["gesamt", "pv"], { gesamt: "Gesamt", pv: "PV" }) },
    render: (v) =>
      monthlyBars(
        "geladene-energie",
        v.mode === "pv" ? "energie-pv" : "energie",
        "kWh",
        colors.orange,
        `Geladene Energie (${v.mode === "pv" ? "PV" : "Gesamt"}) pro Monat`,
        v.period,
      ),
  }),
  widget({
    name: "letzte-ladevorgaenge",
    title: "Letzte Ladevorgänge",
    category: "ladevorgaenge",
    kind: "table",
    defaultSize: "l",
    timeLabel: "Neueste zuerst",
    description: "Die neuesten Ladevorgänge aller Fahrzeuge mit Status, Ladestation und geladener Energie.",
    params: {},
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
  }),

  // Ladestationen
  widget({
    name: "stationsstatus",
    title: "Aktueller Status Ihrer Ladestationen",
    category: "ladestationen",
    kind: "status",
    defaultSize: "m",
    timeLabel: "Jetzt",
    description: "Wie viele Ladepunkte gerade frei, belegt, gestört oder nicht erreichbar sind.",
    params: {},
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
  }),
  widget({
    name: "stationsnutzung",
    title: "Nutzung Ladestationen",
    category: "ladestationen",
    kind: "bars",
    defaultSize: "m",
    description: "Ladepunkte nach Nutzungsdauer: leicht (unter 3 h), moderat (3–6 h), stark (über 6 h).",
    params: { period: DAY_PERIOD, mode: param("Ansicht", ["gesamt", "pv"], { gesamt: "Gesamt", pv: "PV" }) },
    render: (v) =>
      Effect.gen(function* () {
        const points = yield* (yield* DashboardData).stationUsage(v.mode === "pv", daysOf(v.period));
        return <BarChart id="stationsnutzung" points={points} unit="Ladepunkte" color={colors.navy} caption="Ladepunkte nach Nutzungsdauer" />;
      }),
  }),
  widget({
    name: "stoerungen",
    title: "Ladepunkte mit Störung",
    category: "ladestationen",
    kind: "table",
    defaultSize: "m",
    timeLabel: "Jetzt",
    description: "Ladepunkte, die gerade eine Störung melden, mit Fehler und seit wann.",
    params: {},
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
  }),

  // Fuhrpark
  widget({
    name: "fahrzeugauslastung",
    title: "Fahrzeugauslastung",
    category: "fuhrpark",
    kind: "bars",
    defaultSize: "m",
    description: "Anteil der Arbeitstage, an denen die Fahrzeuge unterwegs waren, pro Monat.",
    params: { period: SERIES_PERIOD },
    render: (v) => monthlyBars("fahrzeugauslastung", "auslastung", "%", colors.teal, "Auslastung pro Monat", v.period),
  }),
  widget({
    name: "aktive-fahrzeuge",
    title: "Aktive Fahrzeuge",
    category: "fuhrpark",
    kind: "donut",
    defaultSize: "m",
    description: "Fahrzeuge, die im gewählten Monat gefahren sind, stillstanden oder in Wartung waren.",
    params: { period: period("aktueller-monat", "vormonat") },
    render: (v) =>
      Effect.gen(function* () {
        const months = yield* monthsFor(v.period);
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
  }),
  widget({
    name: "fahrleistung",
    title: "Fahrleistung",
    category: "fuhrpark",
    kind: "bars",
    defaultSize: "m",
    description: "Gefahrene Kilometer des ganzen Fuhrparks pro Monat.",
    params: { period: SERIES_PERIOD },
    render: (v) => monthlyBars("fahrleistung", "fahrleistung", "km", colors.orange, "Gefahrene Kilometer pro Monat", v.period),
  }),
];

export const registry = makeRegistry<DashboardData>(WIDGETS, categories, widgets);

const kindLabel = { kpi: "Kennzahl", bars: "Diagramm", donut: "Diagramm", status: "Status", table: "Tabelle" } as const;

/** "Gesamtkosten (Kennzahl)" where two widgets share a title, else the title */
export const nameOf = (w: WidgetRoute<DashboardData>) =>
  registry.widgets.some((o) => o !== w && o.title === w.title) ? `${w.title} (${kindLabel[w.kind]})` : w.title;

/**
 * What a new user sees: four KPIs two by two beside a chart, then two charts, the sessions
 * table last (every band full):
 *
 *   [ kpi ][ kpi ][ ladungen     ]
 *   [ kpi ][ kpi ][              ]
 *   [ gesamtkosten ][ stationsstatus ]
 *   [ letzte-ladevorgaenge           ]
 */
export const defaultConfig: DashboardConfig = arrange(
  [
    "kpi-gesamtkosten",
    "kpi-lademenge",
    "ladungen",
    "kpi-energiekosten",
    "kpi-ladevorgaenge",
    "gesamtkosten",
    "stationsstatus",
    "letzte-ladevorgaenge",
  ].map((name) => ({ id: `w-${name}`, href: `${WIDGETS}/${name}`, size: registry.byName(name)?.defaultSize ?? "m" })),
);

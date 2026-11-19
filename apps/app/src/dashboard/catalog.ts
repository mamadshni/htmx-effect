/**
 * The widgets a fleet manager can put on the start page, grouped as in the "Widgets anpassen"
 * panel. This is the product-specific part; layout.ts only sees each widget's WidgetSpec.
 *
 * Each widget can be on the page once. What a user can set on it is its settings: the period
 * (the select where its period is shown) and the variant (the switch in its header, e.g.
 * Ladekosten / Betriebskosten). Both are stored with the layout.
 */

import type { Catalog, Layout, Size, WidgetSpec } from "./layout.js";
import { type DayPeriod, type MonthPeriod, type PeriodId, periodLabel } from "./periods.js";

export type CategoryId = "finanzen" | "ladevorgaenge" | "ladestationen" | "fuhrpark";

export const categories: ReadonlyArray<{ readonly id: CategoryId; readonly label: string }> = [
  { id: "finanzen", label: "Finanzen" },
  { id: "ladevorgaenge", label: "Ladevorgänge" },
  { id: "ladestationen", label: "Ladestationen" },
  { id: "fuhrpark", label: "Fuhrpark" },
];

/** how the widget shows its data (also its thumbnail in the panel) */
export type Kind = "kpi" | "bars" | "donut" | "status" | "table";

export interface Variant {
  readonly id: string;
  readonly label: string;
}

export interface Widget extends WidgetSpec {
  readonly category: CategoryId;
  readonly kind: Kind;
  /** what it shows, for the info button and the search */
  readonly description: string;
  /** the periods it can show, the first by default; none: it shows `timeLabel` */
  readonly periods: ReadonlyArray<PeriodId>;
  /** for a widget without periods: "Jetzt", "Neueste zuerst" */
  readonly timeLabel?: string;
  /** columns of 2 it spans at 64rem and below: KPIs side by side, charts and tables across */
  readonly narrowSpan: 1 | 2;
  /** the first one is the default */
  readonly variants: ReadonlyArray<Variant>;
}

const KPI_SIZES: ReadonlyArray<Size> = [3, 4, 6];
const CHART_SIZES: ReadonlyArray<Size> = [4, 6, 8, 12];
const WIDE_SIZES: ReadonlyArray<Size> = [6, 8, 12];

const KPI_PERIODS: ReadonlyArray<MonthPeriod> = ["aktueller-monat", "vormonat", "aktuelles-jahr", "vorjahr"];
const SERIES_PERIODS: ReadonlyArray<MonthPeriod> = ["letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr"];
const DAY_PERIODS: ReadonlyArray<DayPeriod> = ["letzte-30-tage", "letzte-7-tage", "letzte-90-tage"];

type Definition = Omit<Widget, "settings">;

/** the settings follow from the periods and variants */
const widget = (definition: Definition): Widget => ({
  ...definition,
  settings: Object.fromEntries(
    [
      ["period", definition.periods] as const,
      ["variant", definition.variants.map((v) => v.id)] as const,
    ].filter(([, values]) => values.length > 0),
  ),
});

const kpi = (w: Pick<Widget, "id" | "title" | "category" | "description">) =>
  widget({ ...w, kind: "kpi", periods: KPI_PERIODS, sizes: KPI_SIZES, defaultSize: 4, narrowSpan: 1, variants: [] });

const chart = (
  w: Pick<Widget, "id" | "title" | "category" | "description"> & Partial<Pick<Widget, "kind" | "variants" | "periods">>,
) => widget({ kind: "bars", variants: [], periods: SERIES_PERIODS, ...w, sizes: CHART_SIZES, defaultSize: 4, narrowSpan: 2 });

export const widgets: ReadonlyArray<Widget> = [
  kpi({
    id: "kpi-gesamtkosten",
    title: "Gesamtkosten",
    category: "finanzen",
    description: "Lade- und Betriebskosten aller Ladestationen im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
  }),
  kpi({
    id: "kpi-energiekosten",
    title: "Energiekosten",
    category: "finanzen",
    description: "Kosten der geladenen Energie im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
  }),
  chart({
    id: "gesamtkosten",
    title: "Gesamtkosten",
    category: "finanzen",
    description: "Kosten pro Monat, getrennt nach Ladekosten und Betriebskosten.",
    variants: [
      { id: "ladekosten", label: "Ladekosten" },
      { id: "betriebskosten", label: "Betriebskosten" },
    ],
  }),
  chart({
    id: "kostenvergleich",
    title: "Kostenvergleich",
    category: "finanzen",
    periods: ["aktuelles-jahr", "vorjahr"],
    description: "Durchschnittliche Kosten pro kWh an eigenen und an öffentlichen Ladestationen.",
  }),
  kpi({
    id: "kpi-lademenge",
    title: "Lademenge",
    category: "ladevorgaenge",
    description: "Geladene Energie aller Fahrzeuge im gewählten Zeitraum, mit der Veränderung zum Zeitraum davor.",
  }),
  chart({
    id: "ladungen",
    title: "Ladungen",
    category: "ladevorgaenge",
    description: "Anzahl der Ladevorgänge pro Monat, an Wechselstrom (AC) oder Gleichstrom (DC).",
    variants: [
      { id: "ac", label: "AC" },
      { id: "dc", label: "DC" },
    ],
  }),
  chart({
    id: "ladedauer",
    title: "Durchschnittliche Ladedauer",
    category: "ladevorgaenge",
    kind: "donut",
    periods: DAY_PERIODS,
    description: "Wie lange Ladevorgänge dauern: der Durchschnitt und die Verteilung.",
  }),
  chart({
    id: "geladene-energie",
    title: "Geladene Energie",
    category: "ladevorgaenge",
    description: "Geladene Energie pro Monat, gesamt oder nur aus Photovoltaik (PV).",
    variants: [
      { id: "gesamt", label: "Gesamt" },
      { id: "pv", label: "PV" },
    ],
  }),
  widget({
    id: "letzte-ladevorgaenge",
    title: "Letzte Ladevorgänge",
    category: "ladevorgaenge",
    kind: "table",
    timeLabel: "Neueste zuerst",
    periods: [],
    description: "Die neuesten Ladevorgänge aller Fahrzeuge mit Status, Ladestation und geladener Energie.",
    sizes: [8, 12],
    defaultSize: 12,
    narrowSpan: 2,
    variants: [],
  }),
  widget({
    id: "stationsstatus",
    title: "Aktueller Status Ihrer Ladestationen",
    category: "ladestationen",
    kind: "status",
    timeLabel: "Jetzt",
    periods: [],
    description: "Wie viele Ladepunkte gerade frei, belegt, gestört oder nicht erreichbar sind.",
    sizes: WIDE_SIZES,
    defaultSize: 8,
    narrowSpan: 2,
    variants: [],
  }),
  chart({
    id: "stationsnutzung",
    title: "Nutzung Ladestationen",
    category: "ladestationen",
    periods: DAY_PERIODS,
    description: "Ladepunkte nach Nutzungsdauer: leicht (unter 3 h), moderat (3–6 h), stark (über 6 h).",
    variants: [
      { id: "gesamt", label: "Gesamt" },
      { id: "pv", label: "PV" },
    ],
  }),
  widget({
    id: "stoerungen",
    title: "Ladepunkte mit Störung",
    category: "ladestationen",
    kind: "table",
    timeLabel: "Jetzt",
    periods: [],
    description: "Ladepunkte, die gerade eine Störung melden, mit Fehler und seit wann.",
    sizes: WIDE_SIZES,
    defaultSize: 6,
    narrowSpan: 2,
    variants: [],
  }),
  chart({
    id: "fahrzeugauslastung",
    title: "Fahrzeugauslastung",
    category: "fuhrpark",
    description: "Anteil der Arbeitstage, an denen die Fahrzeuge unterwegs waren, pro Monat.",
  }),
  chart({
    id: "aktive-fahrzeuge",
    title: "Aktive Fahrzeuge",
    category: "fuhrpark",
    kind: "donut",
    periods: ["aktueller-monat", "vormonat"],
    description: "Fahrzeuge, die im gewählten Monat gefahren sind, stillstanden oder in Wartung waren.",
  }),
  chart({
    id: "fahrleistung",
    title: "Fahrleistung",
    category: "fuhrpark",
    description: "Gefahrene Kilometer des ganzen Fuhrparks pro Monat.",
  }),
];

export const catalog: Catalog = new Map(widgets.map((w) => [w.id, w]));

export const widgetById = (id: string | undefined) => widgets.find((w) => w.id === id);

/** the period label a widget shows in the panel: its default period, or its time label */
export const timeOf = (w: Widget) => (w.periods[0] ? periodLabel[w.periods[0]] : (w.timeLabel ?? ""));

/** what a new start page shows (the UX concept's overview, its table now a widget too) */
export const defaultLayout: Layout = [
  { widget: "kpi-gesamtkosten", size: 4 },
  { widget: "kpi-energiekosten", size: 4 },
  { widget: "kpi-lademenge", size: 4 },
  { widget: "gesamtkosten", size: 4 },
  { widget: "geladene-energie", size: 4 },
  { widget: "ladungen", size: 4 },
  { widget: "stationsstatus", size: 8 },
  { widget: "stationsnutzung", size: 4 },
  { widget: "letzte-ladevorgaenge", size: 12 },
];

/** the widgets not on the page whose title, description or category contains `query` */
export const available = (layout: Layout, query: string) => {
  const q = query.trim().toLocaleLowerCase("de");
  const placed = new Set(layout.map((p) => p.widget));
  const category = (id: CategoryId) => categories.find((c) => c.id === id)?.label ?? "";
  return widgets.filter(
    (w) =>
      !placed.has(w.id) &&
      (q === "" || [w.title, w.description, category(w.category)].some((text) => text.toLocaleLowerCase("de").includes(q))),
  );
};

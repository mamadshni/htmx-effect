/**
 * The widget types of the fleet dashboard. Every widget is `{ id, type, columns, settings }`,
 * and its settings follow from its type: one map, `WidgetSettings`, says which settings each
 * type has. `Widget<"ladungen">` is a widget of that type with exactly those settings; `Widget`
 * alone is any of them (what a dashboard's `widgets` holds).
 *
 * A new type is one entry in `WidgetSettings` plus its catalog entry (catalog.tsx), which
 * TypeScript then requires, with settings and a render function that match the entry.
 *
 * Settings hold the user's choices; the allowed values with their labels and the defaults (the
 * first option) are in the catalog.
 */

import type { DayPeriod, MonthPeriod } from "./periods.js";

// ---- setting values shared by several types ----

/** a KPI's time span: one month or one year */
export type KpiPeriod = Extract<MonthPeriod, "aktueller-monat" | "vormonat" | "aktuelles-jahr" | "vorjahr">;
/** a monthly chart's time span */
export type SeriesPeriod = Extract<MonthPeriod, "letzte-6-monate" | "letzte-12-monate" | "aktuelles-jahr" | "vorjahr">;
export type { DayPeriod };

/** a KPI's settings (all KPIs) */
export type KpiSettings = { period: KpiPeriod };
/** a widget without settings */
export type NoSettings = Record<never, never>;

// ---- the settings of each type ----

export interface WidgetSettings {
  // Finanzen
  "kpi-gesamtkosten": KpiSettings;
  "kpi-energiekosten": KpiSettings;
  gesamtkosten: { period: SeriesPeriod; variant: "ladekosten" | "betriebskosten" };
  kostenvergleich: { period: "aktuelles-jahr" | "vorjahr" };
  // Ladevorgänge
  "kpi-lademenge": KpiSettings;
  ladungen: { period: SeriesPeriod; variant: "ac" | "dc" };
  ladedauer: { period: DayPeriod };
  "geladene-energie": { period: SeriesPeriod; variant: "gesamt" | "pv" };
  "letzte-ladevorgaenge": NoSettings;
  // Ladestationen
  stationsstatus: NoSettings;
  stationsnutzung: { period: DayPeriod; variant: "gesamt" | "pv" };
  stoerungen: NoSettings;
  // Fuhrpark
  fahrzeugauslastung: { period: SeriesPeriod };
  "aktive-fahrzeuge": { period: "aktueller-monat" | "vormonat" };
  fahrleistung: { period: SeriesPeriod };
}

export type WidgetType = keyof WidgetSettings;

/** a widget of type T with T's settings, nothing else */
export type WidgetWith<T extends string, Settings> = {
  /** this widget on this page (the same type can appear twice) */
  readonly id: string;
  readonly type: T;
  /** its width, out of the grid's 12 */
  readonly columns: number;
  /** only the choices that differ from the type's defaults; a type without settings allows none */
  readonly settings: [keyof Settings] extends [never] ? Readonly<Record<string, never>> : Readonly<Partial<Settings>>;
};

/**
 * A widget whose settings follow from its type: `Widget<"ladungen">` has `{ period, variant: "ac" | "dc" }`.
 * Without a type it is any widget, a union over all types, so `type` decides which settings are allowed.
 */
export type Widget<T extends WidgetType = WidgetType> = { [K in T]: WidgetWith<K, WidgetSettings[K]> }[T];

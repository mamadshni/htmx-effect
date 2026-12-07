/**
 * The widget types (docs/dashboard-roadmap/Widgets and settings.md).
 *
 * Each type is defined on its own: its name and, for each setting, every option it allows; the
 * first option is the default. A user's widget stores one selected option per setting:
 *
 *   type definition   ladungen.settings.period = ["letzte-6-monate", "letzte-12-monate", …]
 *   user's widget     { type: "ladungen", settings: { period: "letzte-12-monate" } }
 *
 * The definitions are values, so the options are there at runtime too (validation, editor);
 * each type's TypeScript type is `typeof` its definition.
 *
 * Add a type: its definition + one line in `widgetTypes` + its catalog entry (catalog.tsx).
 * Remove one: delete those three; stored widgets of it are dropped when a config is read.
 * First version: single select only.
 */

import type { DayPeriod, MonthPeriod } from "./periods.js";

// ---- the base ----

export interface WidgetType {
  readonly name: string;
  /** setting → all its options, the first is the default */
  readonly settings: Readonly<Record<string, ReadonlyArray<string>>>;
}

/** a user's widget of type T: its `type` and one selected option per setting come from T */
export type Widget<T extends WidgetType> = {
  readonly id: string;
  readonly type: T["name"];
  /** out of 12 */
  readonly columns: number;
  /** only the selections that differ from the defaults; a type without settings allows none */
  readonly settings: [keyof T["settings"]] extends [never]
    ? Readonly<Record<string, never>>
    : { readonly [K in keyof T["settings"]]?: T["settings"][K][number] };
};

/** every setting with its selected option (stored selections filled up with the defaults) */
export type SelectedSettings<T extends WidgetType> = { readonly [K in keyof T["settings"]]: T["settings"][K][number] };

/** keeps the option lists as literal types */
const defineType = <const T extends WidgetType>(type: T): T => type;

// ---- options shared by several types ----

const KPI_PERIODS = ["aktueller-monat", "vormonat", "aktuelles-jahr", "vorjahr"] as const satisfies ReadonlyArray<MonthPeriod>;
const SERIES_PERIODS = ["letzte-6-monate", "letzte-12-monate", "aktuelles-jahr", "vorjahr"] as const satisfies ReadonlyArray<MonthPeriod>;
const DAY_PERIODS = ["letzte-30-tage", "letzte-7-tage", "letzte-90-tage"] as const satisfies ReadonlyArray<DayPeriod>;

// ---- Finanzen ----

export const kpiGesamtkosten = defineType({ name: "kpi-gesamtkosten", settings: { period: KPI_PERIODS } });
export const kpiEnergiekosten = defineType({ name: "kpi-energiekosten", settings: { period: KPI_PERIODS } });
export const gesamtkosten = defineType({
  name: "gesamtkosten",
  settings: { period: SERIES_PERIODS, variant: ["ladekosten", "betriebskosten"] },
});
export const kostenvergleich = defineType({ name: "kostenvergleich", settings: { period: ["aktuelles-jahr", "vorjahr"] } });

// ---- Ladevorgänge ----

export const kpiLademenge = defineType({ name: "kpi-lademenge", settings: { period: KPI_PERIODS } });
export const ladungen = defineType({ name: "ladungen", settings: { period: SERIES_PERIODS, variant: ["ac", "dc"] } });
export const ladedauer = defineType({ name: "ladedauer", settings: { period: DAY_PERIODS } });
export const geladeneEnergie = defineType({ name: "geladene-energie", settings: { period: SERIES_PERIODS, variant: ["gesamt", "pv"] } });
export const letzteLadevorgaenge = defineType({ name: "letzte-ladevorgaenge", settings: {} });

// ---- Ladestationen ----

export const stationsstatus = defineType({ name: "stationsstatus", settings: {} });
export const stationsnutzung = defineType({ name: "stationsnutzung", settings: { period: DAY_PERIODS, variant: ["gesamt", "pv"] } });
export const stoerungen = defineType({ name: "stoerungen", settings: {} });

// ---- Fuhrpark ----

export const fahrzeugauslastung = defineType({ name: "fahrzeugauslastung", settings: { period: SERIES_PERIODS } });
export const aktiveFahrzeuge = defineType({ name: "aktive-fahrzeuge", settings: { period: ["aktueller-monat", "vormonat"] } });
export const fahrleistung = defineType({ name: "fahrleistung", settings: { period: SERIES_PERIODS } });

// ---- the types a dashboard can hold: one line each ----

export const widgetTypes = [
  kpiGesamtkosten,
  kpiEnergiekosten,
  gesamtkosten,
  kostenvergleich,
  kpiLademenge,
  ladungen,
  ladedauer,
  geladeneEnergie,
  letzteLadevorgaenge,
  stationsstatus,
  stationsnutzung,
  stoerungen,
  fahrzeugauslastung,
  aktiveFahrzeuge,
  fahrleistung,
] as const;

export type AnyWidgetType = (typeof widgetTypes)[number];

/** any user's widget: `Widget<T>` for one of the types above, so `type` decides the settings */
export type AnyWidget = AnyWidgetType extends infer T ? (T extends WidgetType ? Widget<T> : never) : never;

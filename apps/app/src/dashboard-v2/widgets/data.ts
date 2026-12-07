/**
 * DashboardData: the figures the widgets show, as an Effect service. The product would read
 * them from its billing and charging databases; here `demo` makes up stable figures for the
 * last months (the same on every request, so a reload shows the same page).
 */

import { Context, Effect, Layer } from "effect";
import { monthName, type YearMonth } from "./periods.js";

/** one bar: a short label ("Jan", "AC"), its value, and a longer label for tables ("Jan 2026") */
export interface Point {
  readonly label: string;
  readonly value: number;
  readonly detail?: string;
}

/** what a monthly series counts */
export type MonthlyMetric =
  | "ladekosten"
  | "betriebskosten"
  | "energiekosten"
  | "energie"
  | "energie-pv"
  | "ladungen-ac"
  | "ladungen-dc"
  | "auslastung"
  | "fahrleistung";

export type StationState = "frei" | "belegt" | "fehler" | "nicht-verfuegbar" | "nicht-erreichbar";

export interface ChargingSession {
  readonly id: string;
  readonly status: "lädt" | "beendet" | "Fehler";
  readonly station: string;
  readonly address: string;
  readonly access: "öffentlich" | "eigene";
  readonly current: "AC" | "DC";
  readonly kwh: number;
  readonly driver: string;
}

export interface StationFault {
  readonly station: string;
  readonly chargePoint: string;
  readonly error: string;
  readonly since: Date;
}

export class DashboardData extends Context.Service<
  DashboardData,
  {
    /** one value per month, in the order given, labelled "Jan" … "Dez" */
    readonly monthly: (metric: MonthlyMetric, months: ReadonlyArray<YearMonth>) => Effect.Effect<ReadonlyArray<Point>>;
    /** average cost per kWh in a year, by where the cars charged */
    readonly costPerKwh: (year: number) => Effect.Effect<ReadonlyArray<Point>>;
    /** sessions of the last `days` days by how long they took, and the average in minutes */
    readonly durations: (days: number) => Effect.Effect<{ readonly averageMinutes: number; readonly buckets: ReadonlyArray<Point> }>;
    /** charge points per state, right now */
    readonly stationStates: Effect.Effect<ReadonlyArray<{ readonly state: StationState; readonly count: number }>>;
    readonly stationsUpdatedAt: Effect.Effect<Date>;
    /** charge points by how long they were in use in the last `days` days; `pv`: only those fed by PV */
    readonly stationUsage: (pv: boolean, days: number) => Effect.Effect<ReadonlyArray<Point>>;
    /** vehicles that drove, stood still or were in service in a month */
    readonly vehicles: (month: YearMonth) => Effect.Effect<ReadonlyArray<Point>>;
    readonly recentSessions: Effect.Effect<ReadonlyArray<ChargingSession>>;
    readonly stationFaults: Effect.Effect<ReadonlyArray<StationFault>>;
  }
>()("app/DashboardData") {
  static readonly demo = Layer.sync(DashboardData, () => {
    /** a stable number in [0, 1) for a key: the same figures on every request */
    const noise = (key: string) => {
      let h = 2166136261;
      for (const c of key) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
      return ((h >>> 0) % 10_000) / 10_000;
    };

    /** base value and how much it varies (share of the base) */
    const scale: Record<MonthlyMetric, readonly [number, number]> = {
      ladekosten: [3200, 0.35],
      betriebskosten: [1100, 0.25],
      energiekosten: [2300, 0.35],
      energie: [8200, 0.3],
      "energie-pv": [2100, 0.6],
      "ladungen-ac": [420, 0.3],
      "ladungen-dc": [160, 0.4],
      auslastung: [68, 0.25],
      fahrleistung: [41_000, 0.25],
    };

    return DashboardData.of({
      monthly: (metric, months) =>
        Effect.sync(() => {
          const [base, spread] = scale[metric];
          return months.map((ym) => {
            const value = base * (1 - spread + 2 * spread * noise(`${metric}-${ym.year}-${ym.month}`));
            return {
              label: monthName(ym),
              detail: `${monthName(ym)} ${ym.year}`,
              value: metric === "auslastung" ? Math.min(100, value) : value,
            };
          });
        }),

      costPerKwh: (year) =>
        Effect.sync(() =>
          (
            [
              ["Eigene", 0.21],
              ["Öffentl. AC", 0.39],
              ["Öffentl. DC", 0.69],
            ] as const
          ).map(([label, value]) => ({ label, value: value * (0.9 + 0.2 * noise(`kwh-${label}-${year}`)) })),
        ),

      durations: (days) =>
        Effect.sync(() => {
          const sessions = (days / 30) * 580;
          return {
            averageMinutes: 360 + 120 * noise(`duration-${days}`),
            buckets: [
              { label: "unter 3 h", value: Math.round(sessions * 0.31) },
              { label: "3–6 h", value: Math.round(sessions * 0.42) },
              { label: "über 6 h", value: Math.round(sessions * 0.27) },
            ],
          };
        }),

      stationStates: Effect.succeed([
        { state: "frei", count: 200 },
        { state: "belegt", count: 100 },
        { state: "fehler", count: 22 },
        { state: "nicht-verfuegbar", count: 230 },
        { state: "nicht-erreichbar", count: 150 },
      ]),

      stationsUpdatedAt: Effect.sync(() => {
        const minute = new Date();
        minute.setSeconds(0, 0);
        return minute;
      }),

      stationUsage: (pv, days) =>
        Effect.sync(() =>
          (
            [
              ["leicht < 3 h", 420, 1140],
              ["moderat 3–6 h", 310, 860],
              ["stark > 6 h", 1900, 4980],
            ] as const
          ).map(([label, solar, all]) => ({ label, value: Math.round(((pv ? solar : all) * days) / 30) })),
        ),

      vehicles: (month) =>
        Effect.sync(() => {
          const active = 78 + Math.round(12 * noise(`vehicles-${month.year}-${month.month}`));
          const service = 4 + Math.round(5 * noise(`service-${month.year}-${month.month}`));
          return [
            { label: "aktiv", value: active },
            { label: "stillstehend", value: 114 - active - service },
            { label: "in Wartung", value: service },
          ];
        }),

      recentSessions: Effect.succeed(
        (
          [
            ["lädt", "öffentlich", "AC", 18.4],
            ["beendet", "öffentlich", "DC", 42.9],
            ["beendet", "eigene", "AC", 31.2],
            ["lädt", "öffentlich", "DC", 12.7],
            ["Fehler", "eigene", "AC", 0],
            ["lädt", "eigene", "DC", 25.3],
          ] as const
        ).map(([status, access, current, kwh], i) => ({
          id: String(12345 + i),
          status,
          station: `Ladestation ${(i % 3) + 1}`,
          address: "Musterstraße 241, 1010 Wien",
          access,
          current,
          kwh,
          driver: ["Max Mustermann", "Erika Musterfrau", "Alex Beispiel"][i % 3]!,
        })),
      ),

      stationFaults: Effect.sync(() => {
        const now = Date.now();
        const hours = (h: number) => new Date(now - h * 3_600_000);
        return [
          { station: "Ladestation 2", chargePoint: "Ladepunkt 1", error: "Keine Verbindung zum Backend", since: hours(3) },
          { station: "Depot Simmering", chargePoint: "Ladepunkt 4", error: "Fehlerstromschutz ausgelöst", since: hours(26) },
          { station: "Ladestation 7", chargePoint: "Ladepunkt 2", error: "Stecker verriegelt nicht", since: hours(51) },
        ];
      }),
    });
  });
}

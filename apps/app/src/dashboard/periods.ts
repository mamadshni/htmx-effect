/**
 * The time periods a widget can show, and what they cover. Pure: `today` is passed in.
 *
 * Monthly periods resolve to calendar months (a series has one bar per month; a KPI sums them
 * and compares with the months before, or with the same months a year earlier). Day periods
 * count back from today.
 */

export type MonthPeriod = "aktueller-monat" | "vormonat" | "letzte-6-monate" | "letzte-12-monate" | "aktuelles-jahr" | "vorjahr";
export type DayPeriod = "letzte-7-tage" | "letzte-30-tage" | "letzte-90-tage";
export type PeriodId = MonthPeriod | DayPeriod;

export const periodLabel: Record<PeriodId, string> = {
  "aktueller-monat": "Aktueller Monat",
  vormonat: "Vormonat",
  "letzte-6-monate": "Letzte 6 Monate",
  "letzte-12-monate": "Letzte 12 Monate",
  "aktuelles-jahr": "Aktuelles Jahr",
  vorjahr: "Vorjahr",
  "letzte-7-tage": "Letzte 7 Tage",
  "letzte-30-tage": "Letzte 30 Tage",
  "letzte-90-tage": "Letzte 90 Tage",
};

export const isPeriod = (value: string | undefined): value is PeriodId => value !== undefined && value in periodLabel;

/** a calendar month; `month` 0 = January */
export interface YearMonth {
  readonly year: number;
  readonly month: number;
}

const MONTH_NAMES = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

/** "Mär" */
export const monthName = ({ month }: YearMonth) => MONTH_NAMES[month]!;

/** the month `offset` months from `ym` (negative: earlier) */
export const addMonths = ({ year, month }: YearMonth, offset: number): YearMonth => {
  const total = year * 12 + month + offset;
  return { year: Math.floor(total / 12), month: ((total % 12) + 12) % 12 };
};

const range = (from: YearMonth, count: number) => Array.from({ length: count }, (_, i) => addMonths(from, i));

/** the months a period covers, oldest first */
export const monthsOf = (period: MonthPeriod, today: Date): ReadonlyArray<YearMonth> => {
  const now = { year: today.getFullYear(), month: today.getMonth() };
  switch (period) {
    case "aktueller-monat":
      return [now];
    case "vormonat":
      return [addMonths(now, -1)];
    case "letzte-6-monate":
      return range(addMonths(now, -5), 6);
    case "letzte-12-monate":
      return range(addMonths(now, -11), 12);
    case "aktuelles-jahr":
      return range({ year: now.year, month: 0 }, now.month + 1);
    case "vorjahr":
      return range({ year: now.year - 1, month: 0 }, 12);
  }
};

/**
 * What a KPI over `period` is compared with: a single month with the month before it, a year
 * (or the year so far) with the same months a year earlier.
 */
export const comparisonOf = (period: MonthPeriod, today: Date): { readonly months: ReadonlyArray<YearMonth>; readonly label: string } => {
  const months = monthsOf(period, today);
  if (months.length === 1) {
    return { months: [addMonths(months[0]!, -1)], label: period === "aktueller-monat" ? "gegenüber Vormonat" : "gegenüber dem Monat davor" };
  }
  return {
    months: months.map((m) => addMonths(m, -12)),
    label: period === "vorjahr" ? "gegenüber dem Jahr davor" : "gegenüber Vorjahreszeitraum",
  };
};

export const daysOf = (period: DayPeriod) => ({ "letzte-7-tage": 7, "letzte-30-tage": 30, "letzte-90-tage": 90 })[period];

export const isMonthPeriod = (period: PeriodId): period is MonthPeriod => !period.endsWith("-tage");

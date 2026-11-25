/**
 * From database rows to what the pages show: meter readings → chart samples, and instants →
 * text, both in the station's time zone.
 *
 * A sample's minute counts from midnight of the day the session started (local time), so a
 * session past midnight keeps counting (1440 = 00:00 the next day) and the axis stays in order.
 * Readings come at any second, so it has a fraction (570.5 = 09:30:30), kept to 4 places.
 */

import { Temporal } from "@js-temporal/polyfill";
import type { Reading, Session, Station } from "./db/schema.js";
import type { Sample } from "./draw.js";

const zoned = (instant: string, timeZone: string) => Temporal.Instant.from(instant).toZonedDateTimeISO(timeZone);

/** an instant as a sample minute: minutes since midnight of `startDay` (local time) */
const minuteOf = (startDay: Temporal.PlainDate, instant: string, timeZone: string) => {
  const at = zoned(instant, timeZone);
  const days = startDay.until(at.toPlainDate()).days;
  const minute = days * 1440 + at.hour * 60 + at.minute + at.second / 60;
  return Math.round(minute * 10_000) / 10_000;
};

export const toSamples = (
  session: Session,
  station: Station,
  readings: ReadonlyArray<Reading>,
): ReadonlyArray<Sample> => {
  const startDay = zoned(session.startedAt, station.timeZone).toPlainDate();
  return readings.map((r) => ({ minute: minuteOf(startDay, r.at, station.timeZone), kw: r.kw, kwh: r.kwh }));
};

/** where a session starts on the samples' scale: its first day, and its start as a sample minute */
export interface SessionStart {
  readonly day: Temporal.PlainDate;
  readonly minute: number;
}

export const sessionStart = (session: Session, station: Station): SessionStart => {
  const day = zoned(session.startedAt, station.timeZone).toPlainDate();
  return { day, minute: minuteOf(day, session.startedAt, station.timeZone) };
};

/** an instant (a reading's `at`) as a sample minute */
export const minuteAt = (start: SessionStart, instant: string, timeZone: string) => minuteOf(start.day, instant, timeZone);

/** a sample minute's day, counted from the session's first day (0, 1, …) */
export const dayIndex = (minute: number) => Math.floor(minute / 1440);

/** "25.11.2026": the date of a sample minute */
export const sampleDate = (start: SessionStart, minute: number) =>
  start.day.add({ days: dayIndex(minute) }).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

/** "00:16 h", "01:02:30 h": time since the session started, in sample minutes */
export const elapsed = (minutes: number) => {
  const total = Math.max(0, Math.round(minutes * 60));
  const pad = (n: number) => String(n).padStart(2, "0");
  const hhmm = `${pad(Math.floor(total / 3600))}:${pad(Math.floor(total / 60) % 60)}`;
  return `${total % 60 === 0 ? hhmm : `${hhmm}:${pad(total % 60)}`} h`;
};

/** "Di., 10.11.2026, 18:12" */
export const dateTime = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(
    new Date(instant),
  );

/** "18:12" */
export const time = (instant: string, timeZone: string) =>
  new Intl.DateTimeFormat("de-DE", { timeStyle: "short", timeZone }).format(new Date(instant));

/** "2 h 27 min" from two instants */
export const duration = (from: string, to: string) => {
  const minutes = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} h ${minutes % 60} min` : `${minutes} min`;
};

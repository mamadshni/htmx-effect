import { describe, expect, it } from "vitest";
import { comparisonOf, monthsOf } from "./periods.js";

/** 18 March 2026 */
const today = new Date(2026, 2, 18);
const text = (months: ReadonlyArray<{ year: number; month: number }>) => months.map((m) => `${m.year}-${m.month + 1}`);

describe("monthsOf", () => {
  it("counts back across the turn of the year", () => {
    expect(text(monthsOf("letzte-6-monate", today))).toEqual(["2025-10", "2025-11", "2025-12", "2026-1", "2026-2", "2026-3"]);
    expect(monthsOf("letzte-12-monate", today)).toHaveLength(12);
  });

  it("covers the year so far, or all of last year", () => {
    expect(text(monthsOf("aktuelles-jahr", today))).toEqual(["2026-1", "2026-2", "2026-3"]);
    expect(text(monthsOf("vorjahr", today))).toEqual(Array.from({ length: 12 }, (_, i) => `2025-${i + 1}`));
    expect(text(monthsOf("vormonat", new Date(2026, 0, 5)))).toEqual(["2025-12"]);
  });
});

describe("comparisonOf", () => {
  it("compares a month with the one before, a year with the same months a year earlier", () => {
    expect(text(comparisonOf("aktueller-monat", today).months)).toEqual(["2026-2"]);
    expect(comparisonOf("aktueller-monat", today).label).toBe("gegenüber Vormonat");
    expect(text(comparisonOf("aktuelles-jahr", today).months)).toEqual(["2025-1", "2025-2", "2025-3"]);
    expect(text(comparisonOf("vorjahr", today).months)).toEqual(Array.from({ length: 12 }, (_, i) => `2024-${i + 1}`));
  });
});

import { describe, expect, it } from "vitest";
import { GRID, place, rowCount, spanOn } from "./grid.js";

const rows = (columns: ReadonlyArray<number>, grid: number) => place(columns, grid).map((c) => c.row);

describe("place", () => {
  it("fills a row in order and wraps a widget that does not fit (the 4 × 5 example)", () => {
    expect(place([5, 5, 5, 5], GRID.wide)).toEqual([
      { row: 1, column: 1, span: 5 },
      { row: 1, column: 6, span: 5 },
      { row: 2, column: 1, span: 5 },
      { row: 2, column: 6, span: 5 },
    ]);
  });

  it("keeps the space at the end of a row empty: a later small widget does not move back", () => {
    // 8 + 6 does not fit, so 6 starts row 2; the 4 then fits after it, not into row 1's gap
    expect(rows([8, 6, 4], GRID.wide)).toEqual([1, 2, 2]);
  });

  it("keeps widths on the narrow grid, capped at its 6 columns", () => {
    expect(place([5, 5, 12, 2, 4], GRID.narrow)).toEqual([
      { row: 1, column: 1, span: 5 },
      { row: 2, column: 1, span: 5 },
      { row: 3, column: 1, span: 6 },
      { row: 4, column: 1, span: 2 },
      { row: 4, column: 3, span: 4 },
    ]);
  });

  it("counts rows", () => {
    expect(rowCount(place([], GRID.wide))).toBe(0);
    expect(rowCount(place([4, 4, 4, 12], GRID.wide))).toBe(2);
  });
});

describe("spanOn", () => {
  it("is at least 1 and at most the grid", () => {
    expect(spanOn(0, 12)).toBe(1);
    expect(spanOn(7.9, 12)).toBe(7);
    expect(spanOn(9, 6)).toBe(6);
  });
});

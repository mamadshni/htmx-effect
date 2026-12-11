import { describe, expect, it } from "vitest";
import { GRID, place, rowsOf, type Size, spanOn } from "./grid.js";

/** "row:column" of each widget */
const at = (sizes: ReadonlyArray<Size>, grid: number) => place(sizes, grid).map((c) => `${c.row}:${c.column}`);

describe("sizes", () => {
  it("are 3×2, 6×4 and 12×6 on the wide grid", () => {
    expect((["s", "m", "l"] as const).map((s) => [spanOn(s, GRID.wide), rowsOf(s)])).toEqual([
      [3, 2],
      [6, 4],
      [12, 6],
    ]);
  });

  it("keep their rows and their columns, capped at 6, on the narrow grid: s stays 3×2", () => {
    expect((["s", "m", "l"] as const).map((s) => [spanOn(s, GRID.narrow), rowsOf(s)])).toEqual([
      [3, 2],
      [6, 4],
      [6, 6],
    ]);
  });
});

describe("place", () => {
  it("fills a band in order: four s, then two m, then one l", () => {
    expect(at(["s", "s", "s", "s", "m", "m", "l"], GRID.wide)).toEqual(["1:1", "1:4", "1:7", "1:10", "3:1", "3:7", "7:1"]);
  });

  it("puts widgets under shorter ones next to a taller one (m, s × 4)", () => {
    expect(at(["m", "s", "s", "s", "s"], GRID.wide)).toEqual(["1:1", "1:7", "1:10", "3:7", "3:10"]);
  });

  it("never goes back: a later widget does not fill a gap before the cursor", () => {
    // s, m: 3 + 6 = 9; the second m fits nowhere beside them, so it goes under both (row 5);
    // the last s goes on from there, not back to the free 3 columns beside the first m
    expect(at(["s", "m", "m", "s"], GRID.wide)).toEqual(["1:1", "1:4", "5:1", "5:7"]);
  });

  it("on the narrow grid, two s fit side by side and m and l take the full width", () => {
    expect(at(["s", "s", "s", "m", "l"], GRID.narrow)).toEqual(["1:1", "1:4", "3:1", "5:1", "9:1"]);
  });
});

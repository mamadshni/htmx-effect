import { describe, expect, it } from "vitest";
import { positionsOf, rowCount } from "./positions.js";

describe("positionsOf", () => {
  it("places widgets in order, starting a new row when one does not fit", () => {
    const positions = positionsOf([4, 4, 8, 3, 12]);
    expect(positions).toEqual([
      { row: 1, column: 1 },
      { row: 1, column: 5 },
      { row: 2, column: 1 },
      { row: 2, column: 9 },
      { row: 3, column: 1 },
    ]);
    expect(rowCount(positions)).toBe(3);
    expect(rowCount(positionsOf([]))).toBe(0);
  });
});

/**
 * Sizes and where widgets land on the grid (docs/dashboard-roadmap/v3 Layout rule.md). Pure and
 * import-free, so the server, the browser and tests share it.
 *
 * A widget has one fixed size, set by us per widget (the registry), never by the user. A size
 * is a box: columns of 12 × rows of the grid's fixed row height.
 *
 *   s = 3 × 2 · m = 6 × 4 · l = 12 × 6
 *
 * On the narrow grid (6 columns, at and below 64rem) every size keeps its rows and its columns,
 * capped at 6: s is 3 × 2 everywhere (four in a row on the wide grid, two on the narrow one),
 * m and l take the full 6.
 *
 * Placement is CSS grid's default auto-placement (row by row, not `dense`), so the page needs no
 * stored positions: widgets are placed in their order; each goes to the first free spot where it
 * fits, searching from where the previous one was placed onwards, never back. A widget next to a
 * taller one can so land under a shorter one (`m, s, s`: the second s goes under the first, beside
 * the m). `place` computes exactly that, for the editor's messages and for tests.
 */

export const SIZES = {
  s: { columns: 3, rows: 2 },
  m: { columns: 6, rows: 4 },
  l: { columns: 12, rows: 6 },
} as const;

export type Size = keyof typeof SIZES;

export const isSize = (value: string): value is Size => Object.hasOwn(SIZES, value);

/** "M" */
export const sizeLabel = (size: Size) => size.toUpperCase();

export const GRID = {
  /** above the breakpoint (64rem) */
  wide: 12,
  /** at and below the breakpoint */
  narrow: 6,
} as const;

export type GridName = keyof typeof GRID;

/** the columns a size takes on a grid `gridColumns` wide: its own, capped at the grid's */
export const spanOn = (size: Size, gridColumns: number) => Math.min(SIZES[size].columns, gridColumns);

/** the rows a size takes (the same on every grid) */
export const rowsOf = (size: Size) => SIZES[size].rows;

/** the size whose box on the wide grid is `width` × `height`; another box: none */
export const sizeOfBox = (width: number, height: number): Size | undefined =>
  (Object.keys(SIZES) as Array<Size>).find((size) => SIZES[size].columns === width && SIZES[size].rows === height);

export interface Cell {
  /** 1-based, like CSS grid lines */
  readonly row: number;
  readonly column: number;
  /** the columns it takes on this grid */
  readonly span: number;
  readonly rows: number;
}

/**
 * Each widget's cell, in order, on a grid `gridColumns` wide: CSS grid's sparse auto-placement.
 * A cursor starts at row 1, column 1; each widget takes the first spot at or after the cursor
 * (in reading order) where all its cells are free; the cursor then moves to just after it.
 */
export const place = (sizes: ReadonlyArray<Size>, gridColumns: number): ReadonlyArray<Cell> => {
  const taken = new Set<string>();
  const free = (row: number, column: number, span: number, rows: number) => {
    for (let r = row; r < row + rows; r++) for (let c = column; c < column + span; c++) if (taken.has(`${r}:${c}`)) return false;
    return true;
  };
  let cursor = { row: 1, column: 1 };
  return sizes.map((size) => {
    const span = spanOn(size, gridColumns);
    const rows = rowsOf(size);
    let row = cursor.row;
    let column = cursor.column;
    while (column + span - 1 > gridColumns || !free(row, column, span, rows)) {
      column++;
      if (column + span - 1 > gridColumns) {
        row++;
        column = 1;
      }
    }
    for (let r = row; r < row + rows; r++) for (let c = column; c < column + span; c++) taken.add(`${r}:${c}`);
    cursor = { row, column: column + span };
    return { row, column, span, rows };
  });
};

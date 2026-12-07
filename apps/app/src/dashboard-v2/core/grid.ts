/**
 * Where widgets land on the dashboard grid. Pure and import-free, so the server, the browser
 * (a later drag-and-drop editor) and tests share it.
 *
 * The rule (it is exactly what CSS grid's default auto-placement does, so the page needs no
 * positions): widgets are placed in their order, left to right; a widget that does not fit the
 * rest of a row starts the next row. Space left at the end of a row stays empty on purpose,
 * later widgets never move back into it.
 *
 * A widget stores one width, `columns`, counted on the wide (12-column) grid. On a narrow
 * screen the grid has 6 columns and the widget keeps its width, capped at 6: a 5-column widget
 * takes 5 of 6 there, and a 5-column widget after it starts the next row.
 */

export const GRID = {
  /** above the breakpoint (64rem) */
  wide: 12,
  /** at and below the breakpoint */
  narrow: 6,
} as const;

export type GridName = keyof typeof GRID;

/** the most columns a widget can store: the wide grid's width */
export const MAX_COLUMNS = GRID.wide;

export interface Cell {
  /** 1-based, like CSS grid lines */
  readonly row: number;
  readonly column: number;
  /** the columns it takes on this grid */
  readonly span: number;
}

/** what a widget of `columns` takes on a grid `gridColumns` wide: at least 1, at most the grid */
export const spanOn = (columns: number, gridColumns: number) => Math.min(Math.max(1, Math.trunc(columns)), gridColumns);

/** each widget's cell, in order, on a grid `gridColumns` wide */
export const place = (columns: ReadonlyArray<number>, gridColumns: number): ReadonlyArray<Cell> => {
  let row = 1;
  let used = 0;
  return columns.map((c) => {
    const span = spanOn(c, gridColumns);
    if (used + span > gridColumns) {
      row++;
      used = 0;
    }
    const cell = { row, column: used + 1, span };
    used += span;
    return cell;
  });
};

/** the rows the widgets take (0: none) */
export const rowCount = (cells: ReadonlyArray<Cell>) => cells.at(-1)?.row ?? 0;

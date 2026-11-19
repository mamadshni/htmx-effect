/**
 * Where widgets land on the 12-column grid, the way CSS grid auto-placement puts them: in
 * order, a widget that does not fit the rest of a row starts the next one. No imports, so the
 * editor's browser code (client/dashboard-edit.ts) uses it too: the server places the widgets
 * and the grey cells behind them, and the browser places them again while a widget is dragged.
 */

export const COLUMNS = 12;

export interface Position {
  /** 1-based, like CSS grid lines */
  readonly row: number;
  readonly column: number;
}

export const positionsOf = (sizes: ReadonlyArray<number>): ReadonlyArray<Position> => {
  let row = 1;
  let used = 0;
  return sizes.map((size) => {
    if (used + size > COLUMNS) {
      row++;
      used = 0;
    }
    const position = { row, column: used + 1 };
    used += size;
    return position;
  });
};

/** the rows the widgets take (0: none) */
export const rowCount = (positions: ReadonlyArray<Position>) => positions.at(-1)?.row ?? 0;

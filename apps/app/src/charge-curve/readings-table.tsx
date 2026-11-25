/**
 * A session's meter readings as a table: the table view of "Ladeverlauf", and the data source of
 * its <charge-chart> (`source` = the table's id). Each row's time is a <data value="minute,kW,kWh">,
 * so every reading is in the page once, as text people read and as values the chart draws.
 *
 * <paged-table> (client/paged-table.ts) shows the rows a page at a time; without JavaScript all
 * of them. While a session charges, polls append rows to the <tbody> (`rowsId`), and the chart,
 * watching the table, draws them.
 */

import { clock, kwhText, kwText, type Sample } from "./draw.js";
import { dayIndex, elapsed, sampleDate, type SessionStart } from "./time.js";

export const PAGE_SIZE = 10;

/** the id of the table's <tbody>, where polls append rows */
export const rowsId = (tableId: string) => `${tableId}-rows`;

/**
 * Rows for `samples`. A row shows the date with its time when it is the first one or the day
 * changed since the row before (`previous`: the sample before the first one, for appended rows).
 */
export const ReadingRows = ({
  samples,
  start,
  previous,
}: {
  samples: ReadonlyArray<Sample>;
  start: SessionStart;
  previous?: Sample | undefined;
}) => (
  <>
    {samples.map((sample, i) => {
      const before = i === 0 ? previous : samples[i - 1];
      const date = !before || dayIndex(before.minute) !== dayIndex(sample.minute) ? sampleDate(start, sample.minute) : null;
      return (
        <tr>
          <th scope="row">
            <data value={`${sample.minute},${sample.kw},${sample.kwh}`}>
              {date ? `${date}, ` : ""}
              {clock(sample.minute)} Uhr
            </data>
          </th>
          <td class="curve-number">{elapsed(sample.minute - start.minute)}</td>
          <td class="curve-number">{kwhText(sample)}</td>
          <td class="curve-number">{kwText(sample)}</td>
        </tr>
      );
    })}
  </>
);

export const ReadingsTable = ({
  id,
  caption,
  samples,
  start,
}: {
  id: string;
  caption: string;
  samples: ReadonlyArray<Sample>;
  start: SessionStart;
}) => (
  <paged-table page-size={String(PAGE_SIZE)} label={`Seiten: ${caption}`}>
    <div class="table-scroll">
      <table id={id} class="api-table curve-readings">
        <caption class="visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Zeit</th>
            <th scope="col" class="curve-number">
              Standzeit
            </th>
            <th scope="col" class="curve-number">
              Lademenge
            </th>
            <th scope="col" class="curve-number">
              Leistung
            </th>
          </tr>
        </thead>
        <tbody id={rowsId(id)}>
          <ReadingRows samples={samples} start={start} />
        </tbody>
      </table>
    </div>
  </paged-table>
);

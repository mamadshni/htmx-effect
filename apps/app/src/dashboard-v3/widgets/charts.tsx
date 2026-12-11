/**
 * The widgets' charts, drawn on the server as plain SVG: no script, so they show as soon as
 * the HTML arrives (also when htmx swaps a widget). Each picture is hidden from screen readers
 * and comes with its figures as a visually hidden table instead.
 *
 * The SVG is built as a string (tsx-to-html would rename SVG attributes such as viewBox) and
 * parsed back with fromHtml; every text in it goes through `escape`.
 */

import { fromHtml } from "tsx-to-html";
import type { Point } from "./data.js";

const escape = (text: string) =>
  text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

const numberFormat = (digits: number) =>
  new Intl.NumberFormat("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** "4.386", "0,39": German grouping and decimal comma */
export const formatNumber = (value: number, digits = 0) => numberFormat(digits).format(value);

/** a round axis maximum at or above `value`: 1, 2, 2.5 or 5 times a power of ten */
export const niceMax = (value: number) => {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 2.5, 5, 10].find((f) => f * power >= value) ?? 10;
  return step * power;
};

export interface BarChartProps {
  readonly id: string;
  readonly points: ReadonlyArray<Point>;
  /** "€", "kWh", "%": after the axis numbers and in the table */
  readonly unit: string;
  /** the table's caption: what the bars are */
  readonly caption: string;
  /** a CSS color (a custom property is fine) */
  readonly color: string;
  readonly digits?: number;
}

const W = 320;
const H = 180;
const PAD = { top: 10, right: 6, bottom: 22, left: 44 };

export const BarChart = ({ id, points, unit, caption, color, digits = 0 }: BarChartProps) => {
  const max = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const slot = plotW / Math.max(1, points.length);
  const barW = Math.min(28, slot * 0.55);
  const y = (value: number) => PAD.top + plotH - (value / max) * plotH;
  const axisText = (value: number) => `${formatNumber(value, value < 10 && value !== 0 ? 1 : 0)}${unit === "%" ? " %" : ""}`;

  const grid = [0, max / 2, max]
    .map(
      (v) =>
        `<line x1="${PAD.left}" x2="${W - PAD.right}" y1="${y(v)}" y2="${y(v)}" class="chart__grid"/>` +
        `<text x="${PAD.left - 6}" y="${y(v) + 3}" text-anchor="end" class="chart__axis">${escape(axisText(v))}</text>`,
    )
    .join("");
  const bars = points
    .map((p, i) => {
      const x = PAD.left + i * slot + (slot - barW) / 2;
      return (
        `<rect x="${x}" y="${PAD.top}" width="${barW}" height="${plotH}" rx="2" class="chart__track" style="fill: ${color}"/>` +
        `<rect x="${x}" y="${y(p.value)}" width="${barW}" height="${Math.max(0, PAD.top + plotH - y(p.value))}" rx="2" style="fill: ${color}"/>` +
        `<text x="${x + barW / 2}" y="${H - 6}" text-anchor="middle" class="chart__axis">${escape(p.label)}</text>`
      );
    })
    .join("");
  const svg = `<svg class="chart" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${grid}${bars}</svg>`;

  return (
    <figure class="chart-figure">
      {fromHtml(svg)}
      {/* hidden in a div: a table ignores the class's 1px height and would still take its rows' room */}
      <div class="visually-hidden">
      <table id={`${id}-table`}>
        <caption>{caption}</caption>
        <tbody>
          {points.map((p) => (
            <tr>
              <th scope="row">{p.detail ?? p.label}</th>
              <td>
                {formatNumber(p.value, digits)} {unit}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </figure>
  );
};

export interface Segment {
  readonly label: string;
  readonly value: number;
  readonly color: string;
}

/** a ring of segments with a figure in the middle; the legend is part of the widget */
export const Donut = ({ segments, center, caption }: { segments: ReadonlyArray<Segment>; center: string; caption: string }) => {
  const total = segments.reduce((sum, s) => sum + s.value, 0) || 1;
  const r = 40;
  const length = 2 * Math.PI * r;
  let offset = 0;
  const arcs = segments
    .map((s) => {
      const part = (s.value / total) * length;
      const arc = `<circle r="${r}" cx="60" cy="60" fill="none" stroke-width="16" style="stroke: ${s.color}" stroke-dasharray="${part} ${length - part}" stroke-dashoffset="${-offset}" transform="rotate(-90 60 60)"/>`;
      offset += part;
      return arc;
    })
    .join("");
  const svg =
    `<svg class="donut" viewBox="0 0 120 120" aria-hidden="true" focusable="false">${arcs}` +
    `<text x="60" y="60" text-anchor="middle" dominant-baseline="central" class="donut__center">${escape(center)}</text></svg>`;
  return (
    <figure class="donut-figure">
      {fromHtml(svg)}
      <figcaption class="visually-hidden">
        {caption}: {segments.map((s) => `${s.label} ${formatNumber(s.value)}`).join(", ")}
      </figcaption>
    </figure>
  );
};

/** a small picture of a widget kind, for the catalog */
export const Thumbnail = ({ kind }: { kind: "kpi" | "bars" | "donut" | "status" | "table" }) => {
  const svg = {
    kpi: `<rect x="6" y="10" width="34" height="5" rx="2" fill="#0b1f66"/><rect x="6" y="20" width="22" height="9" rx="2" fill="#0b1f66"/><rect x="6" y="34" width="40" height="4" rx="2" fill="#9aa3b5"/>`,
    bars: [10, 22, 15, 26, 18, 12]
      .map((h, i) => `<rect x="${8 + i * 8}" y="${40 - h}" width="5" height="${h}" fill="#23876f"/>`)
      .join(""),
    donut: `<circle r="13" cx="28" cy="24" fill="none" stroke="#e3e6ea" stroke-width="6"/><circle r="13" cx="28" cy="24" fill="none" stroke="#0b1f66" stroke-width="6" stroke-dasharray="58 24" transform="rotate(-90 28 24)"/>`,
    status: `<circle r="13" cx="18" cy="24" fill="none" stroke="#23876f" stroke-width="6" stroke-dasharray="30 52" transform="rotate(-90 18 24)"/><circle r="13" cx="18" cy="24" fill="none" stroke="#6b6f76" stroke-width="6" stroke-dasharray="30 52" stroke-dashoffset="-30" transform="rotate(-90 18 24)"/><rect x="38" y="14" width="14" height="5" rx="2" fill="#0b1f66"/><rect x="38" y="26" width="10" height="5" rx="2" fill="#0b1f66"/>`,
    table: [0, 1, 2, 3]
      .map((r) => `<rect x="6" y="${8 + r * 9}" width="44" height="${r === 0 ? 5 : 4}" rx="1" fill="${r === 0 ? "#0b1f66" : "#c3c8d4"}"/>`)
      .join(""),
  }[kind];
  return fromHtml(`<svg class="thumbnail" viewBox="0 0 56 48" aria-hidden="true" focusable="false">${svg}</svg>`);
};

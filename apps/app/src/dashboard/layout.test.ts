import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import {
  add,
  type Catalog,
  configure,
  freeInLastRow,
  type Layout,
  move,
  remove,
  resize,
  rowsOf,
  sanitize,
  settingOf,
  type WidgetSpec,
} from "./layout.js";

const spec = (
  id: string,
  sizes: WidgetSpec["sizes"],
  defaultSize: WidgetSpec["defaultSize"],
  settings: WidgetSpec["settings"] = {},
): WidgetSpec => ({ id, title: id, sizes, defaultSize, settings });

const PERIODS = ["6m", "12m", "year"];

const catalog: Catalog = new Map(
  [
    spec("kpi", [3, 4, 6], 4),
    spec("chart", [4, 6, 8, 12], 6, { period: PERIODS, variant: ["ac", "dc"] }),
    spec("status", [6, 8, 12], 8),
    spec("table", [12], 12),
  ].map((s) => [s.id, s]),
);

const layout: Layout = [
  { widget: "kpi", size: 4 },
  { widget: "chart", size: 4 },
  { widget: "status", size: 8 },
];

const ids = (l: Layout) => l.map((p) => p.widget);
const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runSync(effect);
/** the tag of the error a refused change fails with */
const tagOf = <A, E extends { readonly _tag: string }>(effect: Effect.Effect<A, E>) =>
  Effect.runSync(Effect.flip(effect))._tag;

describe("add", () => {
  it("adds at the end with the default width", () => {
    expect(run(add(catalog, layout, "table"))).toEqual([...layout, { widget: "table", size: 12 }]);
  });

  it("adds at an index, clamped into the list", () => {
    expect(ids(run(add(catalog, layout, "table", 1)))).toEqual(["kpi", "table", "chart", "status"]);
    expect(ids(run(add(catalog, layout, "table", -5)))[0]).toBe("table");
    expect(ids(run(add(catalog, layout, "table", 99))).at(-1)).toBe("table");
  });

  it("refuses a widget that is there already, or unknown", () => {
    expect(tagOf(add(catalog, layout, "kpi"))).toBe("AlreadyOnDashboard");
    expect(tagOf(add(catalog, layout, "nope"))).toBe("UnknownWidget");
  });
});

describe("move", () => {
  it("puts the widget at the index counted in the result", () => {
    expect(ids(run(move(layout, "kpi", 2)))).toEqual(["chart", "status", "kpi"]);
    expect(ids(run(move(layout, "status", 0)))).toEqual(["status", "kpi", "chart"]);
    expect(ids(run(move(layout, "chart", 1)))).toEqual(ids(layout));
  });

  it("keeps the width", () => {
    expect(run(move(layout, "status", 0))[0]).toEqual({ widget: "status", size: 8 });
  });

  it("refuses a widget that is not there", () => {
    expect(tagOf(move(layout, "table", 0))).toBe("NotOnDashboard");
  });
});

describe("resize", () => {
  it("sets a width the widget allows", () => {
    expect(run(resize(catalog, layout, "chart", 8))[1]).toEqual({ widget: "chart", size: 8 });
  });

  it("refuses other widths", () => {
    expect(tagOf(resize(catalog, layout, "kpi", 12))).toBe("SizeNotAllowed");
    expect(tagOf(resize(catalog, layout, "kpi", 5))).toBe("SizeNotAllowed");
    expect(tagOf(resize(catalog, layout, "table", 12))).toBe("NotOnDashboard");
  });
});

describe("remove", () => {
  it("takes the widget out", () => {
    expect(ids(run(remove(layout, "chart")))).toEqual(["kpi", "status"]);
    expect(tagOf(remove(layout, "table"))).toBe("NotOnDashboard");
  });
});

describe("configure", () => {
  it("sets an allowed value, keeping the other settings", () => {
    const once = run(configure(catalog, layout, "chart", "period", "12m"));
    const twice = run(configure(catalog, once, "chart", "variant", "dc"));
    expect(twice[1]).toEqual({ widget: "chart", size: 4, settings: { period: "12m", variant: "dc" } });
  });

  it("refuses unknown settings and values, and widgets not on the page", () => {
    expect(tagOf(configure(catalog, layout, "chart", "period", "forever"))).toBe("SettingNotAllowed");
    expect(tagOf(configure(catalog, layout, "kpi", "period", "6m"))).toBe("SettingNotAllowed");
    expect(tagOf(configure(catalog, layout, "table", "period", "6m"))).toBe("NotOnDashboard");
  });

  it("reads a setting back, or its default", () => {
    const chart = catalog.get("chart")!;
    expect(settingOf(chart, { widget: "chart", size: 4 }, "period")).toBe("6m");
    expect(settingOf(chart, { widget: "chart", size: 4, settings: { period: "year" } }, "period")).toBe("year");
    expect(settingOf(chart, { widget: "chart", size: 4, settings: { period: "gone" } }, "period")).toBe("6m");
    expect(settingOf(chart, { widget: "chart", size: 4 }, "colour")).toBeUndefined();
  });
});

describe("sanitize", () => {
  it("drops unknown and repeated widgets and settings, and fixes widths the widget no longer allows", () => {
    const stored: Layout = [
      { widget: "gone", size: 4 },
      { widget: "kpi", size: 12 },
      { widget: "chart", size: 6, settings: { period: "12m", variant: "gone", colour: "red" } },
      { widget: "kpi", size: 3 },
    ];
    expect(sanitize(catalog, stored)).toEqual([
      { widget: "kpi", size: 4 },
      { widget: "chart", size: 6, settings: { period: "12m" } },
    ]);
  });
});

describe("rows", () => {
  it("starts a new row when a widget does not fit the rest of one", () => {
    // 4 + 4 | 8 (does not fit the 4 left) + 3 | 12
    const l: Layout = [
      { widget: "a", size: 4 },
      { widget: "b", size: 4 },
      { widget: "c", size: 8 },
      { widget: "d", size: 3 },
      { widget: "e", size: 12 },
    ];
    expect(rowsOf(l)).toEqual([1, 1, 2, 2, 3]);
    expect(freeInLastRow(l)).toBe(0);
    expect(freeInLastRow(l.slice(0, 4))).toBe(1);
    expect(freeInLastRow([])).toBe(12);
  });
});

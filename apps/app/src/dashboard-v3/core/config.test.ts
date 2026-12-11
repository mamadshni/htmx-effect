import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { addWidget, arrange, type DashboardConfig, decode, moveWidget, removeWidget, repair, setParam, validate } from "./config.js";
import type { RouteSpec, Specs } from "./href.js";

const kpi: RouteSpec = { path: "/w/kpi", defaultSize: "s", params: {} };
const ladungen: RouteSpec = { path: "/w/ladungen", defaultSize: "m", params: { mode: ["ac", "dc"] } };
const status: RouteSpec = { path: "/w/status", defaultSize: "l", params: {} };
const specs: Specs = new Map([kpi, ladungen, status].map((s) => [s.path, s]));

const S = { columns: 3, rows: 2 };
const M = { columns: 6, rows: 4 };
const L = { columns: 12, rows: 6 };

// m, s, s, l: the s go beside the m, the l under all
const config: DashboardConfig = {
  widgets: [
    { id: "a", href: "/w/ladungen", position: { x: 1, y: 1 }, size: M },
    { id: "b", href: "/w/kpi", position: { x: 7, y: 1 }, size: S },
    { id: "c", href: "/w/kpi", position: { x: 10, y: 1 }, size: S },
    { id: "d", href: "/w/status", position: { x: 1, y: 5 }, size: L },
  ],
};

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runSync(effect);
const fails = <A, E>(effect: Effect.Effect<A, E>) => {
  const exit = Effect.runSyncExit(effect);
  return Exit.isFailure(exit) ? exit.cause.toString() : undefined;
};
const ids = (c: DashboardConfig) => c.widgets.map((w) => w.id);
/** "id x:y columns×rows" */
const places = (c: DashboardConfig) => c.widgets.map((w) => `${w.id} ${w.position.x}:${w.position.y} ${w.size.columns}×${w.size.rows}`);

describe("arrange", () => {
  it("writes each widget's position as CSS grid places it, in order, and its size as a box", () => {
    expect(
      arrange([
        { id: "a", href: "/w/ladungen", size: "m" },
        { id: "b", href: "/w/kpi", size: "s" },
        { id: "c", href: "/w/kpi", size: "s" },
        { id: "d", href: "/w/status", size: "l" },
      ]),
    ).toEqual(config);
  });
});

describe("decode", () => {
  it("reads the stored shape", () => {
    expect(run(decode(JSON.parse(JSON.stringify(config))))).toEqual(config);
  });

  it("refuses another shape, and ids with other characters", () => {
    expect(fails(decode({ widgets: {} }))).toBeDefined();
    expect(fails(decode({ widgets: [{ id: "A b", href: "/w/status", position: { x: 1, y: 1 }, size: L }] }))).toBeDefined();
  });

  it("reads a document whose positions or sizes we can't use (repair fixes them)", () => {
    expect(fails(decode({ widgets: [{ id: "a", href: "/w/status", position: "oben", size: "xl" }, { id: "b", href: "/w/status" }] }))).toBeUndefined();
  });
});

describe("repair", () => {
  it("drops unknown routes, hrefs that are not ours and repeated ids; fixes params", () => {
    const repaired = repair(specs, {
      widgets: [
        { id: "a", href: "/w/ladungen?mode=xx", size: M },
        { id: "a", href: "/w/status", size: L },
        { id: "b", href: "/w/weg", size: M },
        { id: "c", href: "https://evil.example/w/status", size: M },
        { id: "d", href: "/w/status?old=1", size: L },
      ],
    });
    expect(places(repaired)).toEqual(["a 1:1 6×4", "d 1:5 12×6"]);
    expect(repaired.widgets.map((w) => w.href)).toEqual(["/w/ladungen", "/w/status"]);
  });

  it("keeps a stored size; a box we don't have, or none, gets the route's default size", () => {
    const repaired = repair(specs, {
      widgets: [
        { id: "a", href: "/w/ladungen", size: L },
        { id: "b", href: "/w/ladungen", size: { columns: 5, rows: 2 } },
        { id: "c", href: "/w/kpi", size: "m" },
        { id: "d", href: "/w/kpi" },
      ],
    });
    expect(repaired.widgets.map((w) => w.size)).toEqual([L, M, S, S]);
  });

  it("places all again in their order: stored positions are derived for now", () => {
    const repaired = repair(specs, {
      widgets: [
        { id: "a", href: "/w/kpi", position: { x: 10, y: 9 }, size: S },
        { id: "b", href: "/w/kpi", position: { x: 1, y: 1 }, size: S },
      ],
    });
    expect(places(repaired)).toEqual(["a 1:1 3×2", "b 4:1 3×2"]);
  });
});

describe("validate", () => {
  it("accepts a valid draft, places it in order, sizes as boxes, hrefs rebuilt", () => {
    expect(run(validate(specs, { widgets: [{ id: "a", href: "/w/ladungen?mode=ac", size: "s" }] }))).toEqual({
      widgets: [{ id: "a", href: "/w/ladungen", position: { x: 1, y: 1 }, size: S }],
    });
  });

  it("refuses unknown routes, params not allowed and repeated ids", () => {
    expect(fails(validate(specs, { widgets: [{ id: "a", href: "/w/weg", size: "m" }] }))).toContain("UnknownWidget");
    expect(fails(validate(specs, { widgets: [{ id: "a", href: "/w/ladungen?mode=xx", size: "m" }] }))).toContain("ParamNotAllowed");
    expect(
      fails(
        validate(specs, {
          widgets: [
            { id: "a", href: "/w/status", size: "l" },
            { id: "a", href: "/w/status", size: "l" },
          ],
        }),
      ),
    ).toContain("DuplicateWidgetId");
  });
});

describe("changes", () => {
  it("adds a widget with its default settings and size, at the end or at an index, and places all again", () => {
    expect(places(run(addWidget(config, { spec: kpi, id: "n" }))).at(-1)).toBe("n 1:11 3×2");
    expect(places(run(addWidget(config, { spec: kpi, id: "n", index: 0 })))).toEqual([
      "n 1:1 3×2",
      "a 4:1 6×4",
      "b 10:1 3×2",
      "c 1:3 3×2",
      "d 1:5 12×6",
    ]);
    expect(fails(addWidget(config, { spec: status, id: "a" }))).toContain("DuplicateWidgetId");
  });

  it("moves a widget to an index counted in the result, clamped, and places all again", () => {
    expect(places(run(moveWidget(config, "a", 2)))).toEqual(["b 1:1 3×2", "c 4:1 3×2", "a 7:1 6×4", "d 1:5 12×6"]);
    expect(ids(run(moveWidget(config, "d", -5)))).toEqual(["d", "a", "b", "c"]);
    expect(fails(moveWidget(config, "x", 0))).toContain("WidgetNotFound");
  });

  it("removes a widget and places the rest again", () => {
    expect(places(run(removeWidget(config, "a")))).toEqual(["b 1:1 3×2", "c 4:1 3×2", "d 1:3 12×6"]);
  });

  it("sets a param in the href, keeping position and size; the default removes it", () => {
    expect(run(setParam(specs, config, "a", "mode", "dc")).widgets[0]).toEqual({
      id: "a",
      href: "/w/ladungen?mode=dc",
      position: { x: 1, y: 1 },
      size: M,
    });
    expect(fails(setParam(specs, config, "a", "mode", "xx"))).toContain("ParamNotAllowed");
    expect(fails(setParam(specs, config, "b", "mode", "ac"))).toContain("ParamNotAllowed");
  });
});

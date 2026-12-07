import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import {
  addWidget,
  applyOverrides,
  configureWidget,
  type DashboardConfig,
  migrate,
  moveWidget,
  removeWidget,
  repair,
  resizeWidget,
  settingsOf,
  type Specs,
  validate,
} from "./config.js";

const specs: Specs = new Map([
  ["kpi", { type: "kpi", columns: { min: 2, max: 6, default: 3 }, settings: { period: ["month", "year"] } }],
  ["chart", { type: "chart", columns: { min: 3, max: 12, default: 6 }, settings: { variant: ["ac", "dc"] } }],
]);

const config = (...widgets: Array<[id: string, type: string, columns: number]>): DashboardConfig => ({
  version: 1,
  widgets: widgets.map(([id, type, columns]) => ({ id, type, columns, settings: {} })),
});

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runSync(effect);
const failure = <A, E extends { _tag: string }>(effect: Effect.Effect<A, E>) => {
  const exit = Effect.runSyncExit(effect);
  return Exit.isFailure(exit) ? Exit.findErrorOption(exit).pipe((o) => (o._tag === "Some" ? o.value._tag : "defect")) : "succeeded";
};

const ids = (c: DashboardConfig) => c.widgets.map((w) => w.id);

describe("changes", () => {
  const base = config(["a", "kpi", 3], ["b", "chart", 6], ["c", "kpi", 3]);

  it("adds at the end with the type's default width, or at an index", () => {
    expect(run(addWidget(specs, base, { type: "chart", id: "d" })).widgets.at(-1)).toEqual({ id: "d", type: "chart", columns: 6, settings: {} });
    expect(ids(run(addWidget(specs, base, { type: "kpi", id: "d", index: 1 })))).toEqual(["a", "d", "b", "c"]);
  });

  it("allows a type twice (instances, not types), but not an id twice", () => {
    expect(ids(run(addWidget(specs, base, { type: "kpi", id: "d" })))).toEqual(["a", "b", "c", "d"]);
    expect(failure(addWidget(specs, base, { type: "kpi", id: "a" }))).toBe("DuplicateWidgetId");
    expect(failure(addWidget(specs, base, { type: "map", id: "d" }))).toBe("UnknownWidgetType");
  });

  it("moves to an index counted in the result, clamped", () => {
    expect(ids(run(moveWidget(base, "a", 2)))).toEqual(["b", "c", "a"]);
    expect(ids(run(moveWidget(base, "c", -5)))).toEqual(["c", "a", "b"]);
    expect(failure(moveWidget(base, "x", 0))).toBe("WidgetNotFound");
  });

  it("resizes within the type's range only", () => {
    expect(run(resizeWidget(specs, base, "b", 5)).widgets[1]!.columns).toBe(5);
    expect(failure(resizeWidget(specs, base, "a", 7))).toBe("ColumnsNotAllowed");
    expect(failure(resizeWidget(specs, base, "a", 2.5))).toBe("ColumnsNotAllowed");
  });

  it("removes and configures", () => {
    expect(ids(run(removeWidget(base, "b")))).toEqual(["a", "c"]);
    expect(run(configureWidget(specs, base, "b", "variant", "dc")).widgets[1]!.settings).toEqual({ variant: "dc" });
    expect(failure(configureWidget(specs, base, "b", "variant", "hpc"))).toBe("SettingNotAllowed");
    expect(failure(configureWidget(specs, base, "a", "variant", "dc"))).toBe("SettingNotAllowed");
  });

  it("stores only choices: back to the default removes the key", () => {
    const set = run(configureWidget(specs, base, "b", "variant", "dc"));
    expect(run(configureWidget(specs, set, "b", "variant", "ac")).widgets[1]!.settings).toEqual({});
  });
});

describe("applyOverrides", () => {
  const stored: DashboardConfig = {
    version: 1,
    widgets: [
      { id: "a", type: "kpi", columns: 3, settings: { period: "year" } },
      { id: "b", type: "chart", columns: 6, settings: {} },
    ],
  };

  it("shows temporary settings on top and keeps only what really differs", () => {
    const result = applyOverrides(
      specs,
      stored,
      new Map([
        ["a", { period: "year" }], // the stored value: dropped
        ["b", { variant: "dc", period: "year" }], // chart has no period: dropped
        ["x", { variant: "dc" }], // unknown widget: dropped
      ]),
    );
    expect(result.config.widgets[0]!.settings).toEqual({ period: "year" });
    expect(result.config.widgets[1]!.settings).toEqual({ variant: "dc" });
    expect([...result.overrides]).toEqual([["b", { variant: "dc" }]]);
  });

  it("refuses values the widget does not allow", () => {
    expect(applyOverrides(specs, stored, new Map([["b", { variant: "hpc" }]])).overrides.size).toBe(0);
  });
});

describe("reading and writing", () => {
  it("repairs what the catalog no longer allows, without failing", () => {
    const stored: DashboardConfig = {
      version: 1,
      widgets: [
        { id: "a", type: "kpi", columns: 9, settings: { period: "year", gone: "x" } },
        { id: "a", type: "chart", columns: 6, settings: {} },
        { id: "b", type: "map", columns: 6, settings: {} },
        { id: "c", type: "chart", columns: 1, settings: { variant: "hpc" } },
      ],
    };
    expect(repair(specs, stored).widgets).toEqual([
      { id: "a", type: "kpi", columns: 6, settings: { period: "year" } },
      { id: "c", type: "chart", columns: 3, settings: {} },
    ]);
  });

  it("validates strictly", () => {
    expect(failure(validate(specs, config(["a", "kpi", 3], ["a", "kpi", 3])))).toBe("DuplicateWidgetId");
    expect(failure(validate(specs, config(["a", "kpi", 12])))).toBe("ColumnsNotAllowed");
    expect(failure(validate(specs, config(["a", "map", 3])))).toBe("UnknownWidgetType");
    expect(run(validate(specs, config(["a", "kpi", 3])))).toEqual(config(["a", "kpi", 3]));
  });

  it("fills in default settings", () => {
    expect(settingsOf(specs.get("kpi")!, { id: "a", type: "kpi", columns: 3, settings: {} })).toEqual({ period: "month" });
  });

  it("migrates the /dashboard (v1) format", () => {
    expect(run(migrate([{ widget: "kpi", size: 4, settings: { period: "year" } }, { widget: "chart", size: 8 }]))).toEqual({
      version: 1,
      widgets: [
        { id: "kpi", type: "kpi", columns: 4, settings: { period: "year" } },
        { id: "chart", type: "chart", columns: 8, settings: {} },
      ],
    });
    expect(failure(migrate({ version: 99, widgets: [] }))).toBe("UnreadableConfig");
  });

  it("allows only [a-z0-9-] in ids, types and settings", () => {
    const bad = (w: object) => failure(migrate({ version: 1, widgets: [{ id: "a", type: "kpi", columns: 3, settings: {}, ...w }] }));
    expect(bad({})).toBe("succeeded");
    expect(bad({ id: "a:b" })).toBe("UnreadableConfig");
    expect(bad({ type: "KPI" })).toBe("UnreadableConfig");
    expect(bad({ settings: { period: "<script>" } })).toBe("UnreadableConfig");
  });
});

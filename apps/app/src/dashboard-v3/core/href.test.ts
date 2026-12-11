import { describe, expect, it } from "vitest";
import { buildHref, defaultsOf, parseHref, readHref, type RouteSpec, type Specs } from "./href.js";

const ladungen: RouteSpec = {
  path: "/w/ladungen",
  defaultSize: "s",
  params: { period: ["letzte-6-monate", "vorjahr"], mode: ["ac", "dc"] },
};
const status: RouteSpec = { path: "/w/status", defaultSize: "m", params: {} };
const specs: Specs = new Map([ladungen, status].map((s) => [s.path, s]));

describe("parseHref", () => {
  it("accepts a path with a query on our origin", () => {
    const parsed = parseHref("/w/ladungen?mode=dc");
    expect(parsed?.path).toBe("/w/ladungen");
    expect(parsed?.query.get("mode")).toBe("dc");
  });

  it.each(["javascript:alert(1)", "https://evil.example/w/ladungen", "//evil.example/w/ladungen", "/\\evil.example", "w/ladungen", ""])(
    "refuses %j",
    (href) => {
      expect(parseHref(href)).toBeUndefined();
    },
  );

  it("refuses an href that is too long", () => {
    expect(parseHref(`/w/ladungen?mode=${"a".repeat(600)}`)).toBeUndefined();
  });
});

describe("buildHref", () => {
  it("keeps only values that differ from the default, in the route's order", () => {
    expect(buildHref(ladungen, { mode: "dc", period: "vorjahr" })).toBe("/w/ladungen?period=vorjahr&mode=dc");
    expect(buildHref(ladungen, defaultsOf(ladungen))).toBe("/w/ladungen");
  });
});

describe("readHref", () => {
  it("fills in the defaults", () => {
    const read = readHref(specs, "/w/ladungen?mode=dc", "strict");
    expect(read).toMatchObject({ values: { period: "letzte-6-monate", mode: "dc" }, href: "/w/ladungen?mode=dc" });
  });

  it("drops a default given explicitly", () => {
    expect(readHref(specs, "/w/ladungen?mode=ac", "strict")).toMatchObject({ href: "/w/ladungen" });
  });

  it("names a path that is no widget route", () => {
    expect(readHref(specs, "/w/gibt-es-nicht", "lenient")).toEqual({ _tag: "UnknownRoute", path: "/w/gibt-es-nicht" });
  });

  it("lenient: drops unknown params and sets values no longer allowed back to the default", () => {
    expect(readHref(specs, "/w/ladungen?mode=xx&old=1&period=vorjahr", "lenient")).toMatchObject({
      values: { period: "vorjahr", mode: "ac" },
      href: "/w/ladungen?period=vorjahr",
    });
  });

  it("strict: refuses unknown params, values not allowed and a param given twice", () => {
    expect(readHref(specs, "/w/ladungen?old=1", "strict")).toEqual({ _tag: "UnknownParam", key: "old" });
    expect(readHref(specs, "/w/ladungen?mode=xx", "strict")).toEqual({ _tag: "ParamNotAllowed", key: "mode", value: "xx" });
    expect(readHref(specs, "/w/ladungen?mode=ac&mode=dc", "strict")).toEqual({ _tag: "ParamNotAllowed", key: "mode", value: "ac,dc" });
  });
});

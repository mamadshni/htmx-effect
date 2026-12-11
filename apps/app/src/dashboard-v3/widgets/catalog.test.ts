import { Schema } from "effect";
import { describe, expect, it } from "vitest";
import { repair } from "../core/config.js";
import { WIDGETS } from "../paths.js";
import { defaultConfig, registry } from "./catalog.js";
import { querySchema } from "./registry.js";

describe("catalog", () => {
  it("serves every widget under its name", () => {
    for (const w of registry.widgets) expect(registry.byPath(`${WIDGETS}/${w.name}`)).toBe(w);
  });

  it("has a label for every option of every param", () => {
    for (const w of registry.widgets) {
      for (const p of Object.values(w.params)) for (const o of p.options) expect(p.labels[o], `${w.name}: ${o}`).toBeTruthy();
    }
  });

  it("its default dashboard passes the rules unchanged", () => {
    expect(repair(registry.specs, defaultConfig)).toEqual(defaultConfig);
  });
});

describe("a widget's query Schema", () => {
  const ladungen = registry.byName("ladungen")!;
  const decode = Schema.decodeUnknownSync(querySchema(ladungen.params));

  it("fills in the defaults for missing params", () => {
    expect(decode({})).toEqual({ period: "letzte-6-monate", mode: "ac" });
  });

  it("decodes allowed values and ignores other params", () => {
    expect(decode({ mode: "dc", foo: "bar" })).toEqual({ period: "letzte-6-monate", mode: "dc" });
  });

  it("refuses a value the param does not allow", () => {
    expect(() => decode({ mode: "xx" })).toThrow();
  });
});

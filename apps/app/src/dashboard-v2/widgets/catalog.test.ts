import { describe, expect, it } from "vitest";
import { settingsOf } from "../core/config.js";
import { registry } from "./catalog.js";
import { ladungen, widgetTypes } from "./types.js";

describe("catalog", () => {
  it("has exactly one entry per widget type, in the types' names", () => {
    expect(registry.definitions.map((d) => d.type).sort()).toEqual(widgetTypes.map((t) => t.name).sort());
  });

  it("takes the options, their order and the default from the type definition", () => {
    const definition = registry.byType("ladungen")!;
    expect(definition.settings["variant"]!.options).toEqual([
      { value: "ac", label: "AC" },
      { value: "dc", label: "DC" },
    ]);
    expect(registry.specs.get("ladungen")!.settings).toEqual(ladungen.settings);
    expect(settingsOf(registry.specs.get("ladungen")!, { id: "w", type: "ladungen", columns: 4, settings: { variant: "dc" } })).toEqual({
      period: "letzte-6-monate",
      variant: "dc",
    });
  });

  it("labels every option", () => {
    for (const d of registry.definitions)
      for (const s of Object.values(d.settings)) for (const o of s.options) expect(o.label, `${d.type} ${o.value}`).not.toBe(o.value);
  });
});

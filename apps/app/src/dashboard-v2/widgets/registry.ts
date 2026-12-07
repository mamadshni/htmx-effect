/**
 * What a widget type is, for the page: its spec for the rules (core/config.ts) plus what the
 * user sees (title, description, category, the controls for its settings) and how it draws
 * itself. The registry is the one place that knows all types; adding a widget type is one
 * definition in the catalog, nothing in the grid, the store or the editor changes.
 *
 * Settings are declared, not coded: each is a list of options with labels, shown as a select
 * (period) or a switch (variant). That keeps them storable as plain strings, validated by the
 * same lists, and drawable by one generic control.
 *
 * A definition is typed by its widget (`WidgetDefinition<R, Widget<"gesamtkosten">>`): it must declare
 * exactly that widget's settings, each option a value of the setting's type, and its render
 * function gets those settings typed. The registry holds them as `WidgetDefinition<R>` (any
 * widget), which is what the generic page, editor and rules work with.
 */

import type { Effect } from "effect";
import type { SettingsOf, StoredWidget, WidgetShape, WidgetSpec } from "../core/config.js";

export interface SettingOption<V extends string = string> {
  readonly value: V;
  readonly label: string;
}

export interface SettingDefinition<V extends string = string> {
  /** "Zeitraum", "Ansicht": the control's accessible name */
  readonly label: string;
  /** a select (many options, e.g. periods) or a segmented switch (two or three, e.g. AC / DC) */
  readonly control: "select" | "switch";
  /** the first is the default */
  readonly options: ReadonlyArray<SettingOption<V>>;
}

/** one declaration per setting of the widget, its options of the setting's type */
export type SettingDefinitions<W extends WidgetShape> = { readonly [K in keyof SettingsOf<W>]-?: SettingDefinition<SettingsOf<W>[K] & string> };

/** how a widget shows its data (also its thumbnail in the editor) */
export type Kind = "kpi" | "bars" | "donut" | "status" | "table";

export interface Category {
  readonly id: string;
  readonly label: string;
}

export interface WidgetDefinition<R, W extends WidgetShape = StoredWidget> {
  readonly type: W["type"];
  readonly category: string;
  readonly kind: Kind;
  readonly title: string;
  /** what it shows: the info button and the editor's search */
  readonly description: string;
  /** shown instead of a period for widgets without one: "Jetzt", "Neueste zuerst" */
  readonly timeLabel?: string;
  /** its widths in columns of 12, and the one it gets when added */
  readonly columns: WidgetSpec["columns"];
  readonly settings: SettingDefinitions<W>;
  /**
   * its content for resolved settings (every setting present, with an allowed value). A method,
   * not a function property, so a `WidgetDefinition<R, Widget<"gesamtkosten">>` can sit in the registry
   * as `WidgetDefinition<R>`: the registry only calls it with settings `settingsOf` checked.
   */
  render(settings: SettingsOf<W>): Effect.Effect<JSX.Node, never, R>;
}

/** the part the rules see */
export const specOf = <R>(d: WidgetDefinition<R>): WidgetSpec => ({
  type: d.type,
  columns: d.columns,
  settings: Object.fromEntries(Object.entries(d.settings).map(([key, s]) => [key, s.options.map((o) => o.value)])),
});

export interface Registry<R> {
  readonly categories: ReadonlyArray<Category>;
  readonly definitions: ReadonlyArray<WidgetDefinition<R>>;
  readonly byType: (type: string) => WidgetDefinition<R> | undefined;
  readonly specs: ReadonlyMap<string, WidgetSpec>;
}

export const makeRegistry = <R>(categories: ReadonlyArray<Category>, definitions: ReadonlyArray<WidgetDefinition<R>>): Registry<R> => {
  const byType = new Map(definitions.map((d) => [d.type, d]));
  if (byType.size !== definitions.length) throw new Error("widget registry: a type is defined twice");
  return {
    categories,
    definitions,
    byType: (type) => byType.get(type),
    specs: new Map(definitions.map((d) => [d.type, specOf(d)])),
  };
};

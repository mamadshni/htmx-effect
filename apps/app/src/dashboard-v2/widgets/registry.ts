/**
 * What a widget type is, for the page. Two layers:
 *
 * - `CatalogEntry<R, T>`: written per type in catalog.tsx, next to its definition T (types.ts):
 *   title, description, category, width range, a label for each setting and each of its options,
 *   and how it draws itself. Typed by T: a label for every option, `render` gets T's settings.
 * - `WidgetDefinition<R>`: the same, resolved for the generic page, editor and rules: each
 *   setting with its options in order (from T) and their labels.
 *
 * The registry is the one place that knows all types; adding a widget type changes nothing in
 * the grid, the store or the editor.
 */

import type { Effect } from "effect";
import type { WidgetSpec } from "../core/config.js";
import type { SelectedSettings, WidgetType } from "./types.js";

/** how a setting is shown: its name, its control and a label for each of its options */
export interface SettingLabels<V extends string = string> {
  /** "Zeitraum", "Ansicht": the control's accessible name */
  readonly label: string;
  /** a select (many options, e.g. periods) or a segmented switch (two or three, e.g. AC / DC) */
  readonly control: "select" | "switch";
  readonly options: Readonly<Record<V, string>>;
}

export interface SettingOption {
  readonly value: string;
  readonly label: string;
}

/** a setting resolved: its options in the type's order (the first is the default), labelled */
export interface SettingDefinition {
  readonly label: string;
  readonly control: "select" | "switch";
  readonly options: ReadonlyArray<SettingOption>;
}

/** how a widget shows its data (also its thumbnail in the editor) */
export type Kind = "kpi" | "bars" | "donut" | "status" | "table";

export interface Category {
  readonly id: string;
  readonly label: string;
}

interface Shown {
  readonly category: string;
  readonly kind: Kind;
  readonly title: string;
  /** what it shows: the info button and the editor's search */
  readonly description: string;
  /** shown instead of a period for widgets without one: "Jetzt", "Neueste zuerst" */
  readonly timeLabel?: string;
  /** its widths in columns of 12, and the one it gets when added */
  readonly columns: WidgetSpec["columns"];
}

/** a type's catalog entry, typed by its definition T */
export interface CatalogEntry<R, T extends WidgetType> extends Shown {
  /** the type: its name and its settings' options */
  readonly widget: T;
  /** a label for each setting and each of its options */
  readonly settings: { readonly [K in keyof T["settings"]]-?: SettingLabels<T["settings"][K][number]> };
  /**
   * its content for every setting's selected option. A method, not a function property, so an
   * entry of any type fits `CatalogEntry<R, WidgetType>` in the registry.
   */
  render(settings: SelectedSettings<T>): Effect.Effect<JSX.Node, never, R>;
}

/** a type resolved, for the generic page, editor and rules */
export interface WidgetDefinition<R> extends Shown {
  readonly type: string;
  readonly settings: Readonly<Record<string, SettingDefinition>>;
  /** its content; settings already checked against the options (`settingsOf`) */
  readonly render: (settings: Readonly<Record<string, string>>) => Effect.Effect<JSX.Node, never, R>;
}

const resolve = <R>(entry: CatalogEntry<R, WidgetType>): WidgetDefinition<R> => {
  const { widget, settings: labels, render, ...shown } = entry;
  const settings = Object.fromEntries(
    Object.entries(widget.settings).map(([key, options]) => {
      const l = labels[key];
      if (l === undefined) throw new Error(`widget registry: ${widget.name} has no labels for ${key}`);
      return [key, { label: l.label, control: l.control, options: options.map((value) => ({ value, label: l.options[value] ?? value })) }];
    }),
  );
  return { ...shown, type: widget.name, settings, render: (s) => render.call(entry, s) };
};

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

export const makeRegistry = <R>(categories: ReadonlyArray<Category>, entries: ReadonlyArray<CatalogEntry<R, WidgetType>>): Registry<R> => {
  const definitions = entries.map(resolve);
  const byType = new Map(definitions.map((d) => [d.type, d]));
  if (byType.size !== definitions.length) throw new Error("widget registry: a type is defined twice");
  return {
    categories,
    definitions,
    byType: (type) => byType.get(type),
    specs: new Map(definitions.map((d) => [d.type, specOf(d)])),
  };
};

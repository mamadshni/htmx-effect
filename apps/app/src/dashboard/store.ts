/**
 * DashboardStore: each user's start page layout, and the draft they are editing, as an Effect
 * service. The product would keep both in a database (a row per user and kind, the layout as
 * JSON, decoded with the Layout schema and read back through `sanitize`, since the catalog
 * changes). `memory` keeps them in the server's memory: they survive reloads, not restarts.
 *
 * The editor changes the draft only; `save` makes it the layout, `discard` drops it. A draft
 * left without either is still there when the editor is opened again. A widget setting changed
 * on the start page goes into the layout and, where it can, into an open draft too, so saving
 * the draft does not undo it.
 *
 * Changes go one at a time (a synchronized ref), so two quick drops cannot lose each other.
 */

import { Context, Data, Effect, Layer, SynchronizedRef } from "effect";
import { type Catalog, type Layout, sanitize } from "./layout.js";

/** the store cannot be read or written (a real database can fail; the memory one does not) */
export class StoreError extends Data.TaggedError("StoreError")<{ readonly message: string; readonly cause?: unknown }> {}

export interface Draft {
  readonly layout: Layout;
  /** whether it differs from the saved layout */
  readonly changed: boolean;
}

type Change<E> = (layout: Layout) => Effect.Effect<Layout, E>;

export class DashboardStore extends Context.Service<
  DashboardStore,
  {
    /** the user's layout, or the default one when they never saved one */
    readonly get: (user: string) => Effect.Effect<Layout, StoreError>;
    /** change the layout (a failed change keeps it); an open draft gets the change too, if it applies */
    readonly update: <E>(user: string, change: Change<E>) => Effect.Effect<Layout, E | StoreError>;
    /** the draft being edited: the layout until the first change */
    readonly draft: (user: string) => Effect.Effect<Draft, StoreError>;
    /** change the draft; a failed change keeps it */
    readonly updateDraft: <E>(user: string, change: Change<E>) => Effect.Effect<Layout, E | StoreError>;
    /** the draft becomes the layout */
    readonly save: (user: string) => Effect.Effect<Layout, StoreError>;
    /** drop the draft */
    readonly discard: (user: string) => Effect.Effect<void, StoreError>;
  }
>()("app/DashboardStore") {
  static readonly memory = (catalog: Catalog, defaultLayout: Layout) =>
    Layer.effect(
      DashboardStore,
      Effect.gen(function* () {
        interface State {
          readonly saved: ReadonlyMap<string, Layout>;
          readonly drafts: ReadonlyMap<string, Layout>;
        }
        const state = yield* SynchronizedRef.make<State>({ saved: new Map(), drafts: new Map() });
        const savedOf = (s: State, user: string) => sanitize(catalog, s.saved.get(user) ?? defaultLayout);
        const draftOf = (s: State, user: string) => {
          const draft = s.drafts.get(user);
          return draft ? sanitize(catalog, draft) : savedOf(s, user);
        };
        const same = (a: Layout, b: Layout) => JSON.stringify(a) === JSON.stringify(b);
        const withEntry = (map: ReadonlyMap<string, Layout>, user: string, layout: Layout | undefined) => {
          const next = new Map(map);
          if (layout) next.set(user, layout);
          else next.delete(user);
          return next;
        };

        return DashboardStore.of({
          get: (user) => SynchronizedRef.get(state).pipe(Effect.map((s) => savedOf(s, user))),

          update: (user, change) =>
            SynchronizedRef.modifyEffect(state, (s) =>
              Effect.gen(function* () {
                const next = yield* change(savedOf(s, user));
                const draft = s.drafts.get(user);
                // the draft may not have the widget any more: then it stays as it is
                const nextDraft = draft && (yield* change(draft).pipe(Effect.catch(() => Effect.succeed(draft))));
                return [next, { saved: withEntry(s.saved, user, next), drafts: withEntry(s.drafts, user, nextDraft) }] as const;
              }),
            ),

          draft: (user) =>
            SynchronizedRef.get(state).pipe(
              Effect.map((s) => {
                const layout = draftOf(s, user);
                return { layout, changed: !same(layout, savedOf(s, user)) };
              }),
            ),

          updateDraft: (user, change) =>
            SynchronizedRef.modifyEffect(state, (s) =>
              change(draftOf(s, user)).pipe(Effect.map((next) => [next, { ...s, drafts: withEntry(s.drafts, user, next) }] as const)),
            ),

          save: (user) =>
            SynchronizedRef.modify(state, (s) => {
              const layout = draftOf(s, user);
              return [layout, { saved: withEntry(s.saved, user, layout), drafts: withEntry(s.drafts, user, undefined) }] as const;
            }),

          discard: (user) =>
            SynchronizedRef.update(state, (s) => ({ ...s, drafts: withEntry(s.drafts, user, undefined) })),
        });
      }),
    );

  /** the default layout, as a change (for "Auf Standard zurücksetzen" in the draft) */
  static readonly toDefault = (defaultLayout: Layout): Change<never> => () => Effect.succeed(defaultLayout);
}

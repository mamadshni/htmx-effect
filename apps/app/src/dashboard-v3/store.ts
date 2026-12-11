/**
 * DashboardConfigStore: each user's dashboard configuration, as an Effect service.
 *
 * In the product the configuration's history is kept as events (event sourcing): a save is a
 * new event in the user's stream, and `revision` is the stream's version. A save names the
 * revision it started from and is refused (RevisionConflict) when someone saved in between,
 * e.g. the same user in a second tab: the same check an event store makes on append.
 *
 * Reading is lenient: the stored JSON is decoded (its shape) and repaired against the current
 * widget routes (core/config.ts), so a removed route or param never breaks a page. No
 * configuration yet: the default one.
 *
 * `memory` is the playground's stand-in: the latest configuration per user as a JSON string in
 * memory (it survives reloads, not restarts), read back through the same decode/repair path.
 */

import { Context, Data, Effect, Layer, SynchronizedRef } from "effect";
import { type DashboardConfig, decode, repair } from "./core/config.js";
import type { Specs } from "./core/href.js";

/** the store cannot be read or written (a real one can fail; the memory one does not) */
export class StoreError extends Data.TaggedError("StoreError")<{ readonly message: string; readonly cause?: unknown }> {}

/** someone saved since the revision the change started from */
export class RevisionConflict extends Data.TaggedError("RevisionConflict")<{ readonly expected: number; readonly actual: number }> {}

export interface Stored {
  readonly config: DashboardConfig;
  /** 0: never saved (the default configuration) */
  readonly revision: number;
}

export class DashboardConfigStore extends Context.Service<
  DashboardConfigStore,
  {
    /** the user's configuration as the current routes allow it, or the default one */
    readonly get: (user: string) => Effect.Effect<Stored, StoreError>;
    /** store a whole configuration (already validated) if nobody saved since `expected` */
    readonly save: (user: string, config: DashboardConfig, expected: number) => Effect.Effect<Stored, StoreError | RevisionConflict>;
  }
>()("app/DashboardV3ConfigStore") {
  static readonly memory = (specs: Specs, defaultConfig: DashboardConfig) =>
    Layer.effect(
      DashboardConfigStore,
      Effect.gen(function* () {
        interface Row {
          readonly json: string;
          readonly revision: number;
        }
        const rows = yield* SynchronizedRef.make<ReadonlyMap<string, Row>>(new Map());

        /** a row as the page uses it: parsed, decoded, repaired; unreadable: logged, the default */
        const read = (row: Row | undefined): Effect.Effect<Stored> =>
          row === undefined
            ? Effect.succeed({ config: repair(specs, defaultConfig), revision: 0 })
            : Effect.try(() => JSON.parse(row.json) as unknown).pipe(
                Effect.flatMap(decode),
                Effect.map((config) => ({ config: repair(specs, config), revision: row.revision })),
                Effect.catch((error) =>
                  Effect.logWarning("dashboard-v3 config unreadable, showing the default", error).pipe(
                    Effect.as({ config: repair(specs, defaultConfig), revision: row.revision }),
                  ),
                ),
              );

        return DashboardConfigStore.of({
          get: (user) => SynchronizedRef.get(rows).pipe(Effect.flatMap((map) => read(map.get(user)))),

          save: (user, config, expected) =>
            SynchronizedRef.modifyEffect(rows, (map) => {
              const actual = map.get(user)?.revision ?? 0;
              if (actual !== expected) return Effect.fail(new RevisionConflict({ expected, actual }));
              const stored = { config, revision: actual + 1 };
              const next = new Map(map);
              next.set(user, { json: JSON.stringify(config), revision: stored.revision });
              return Effect.succeed([stored, next] as const);
            }),
        });
      }),
    );
}

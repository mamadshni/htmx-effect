/**
 * DashboardConfigStore: each user's dashboard configuration, as an Effect service.
 *
 * In the product: one row per user, e.g.
 *   dashboard_config(user_id PK, config JSONB, revision INT, updated_at TIMESTAMPTZ)
 * `config` holds the JSON of core/config.ts as it was written; it is read back through
 * `migrate` (older formats) and `repair` (the catalog changed since), so old rows never break
 * a page and never need a bulk rewrite. No row: the default configuration.
 *
 * `revision` is optimistic locking: a save names the revision it started from and is refused
 * (RevisionConflict) when someone saved in between, e.g. the same user in a second tab. A
 * database does the same with `UPDATE … WHERE revision = $expected`.
 *
 * `memory` is the playground's stand-in: it keeps the rows as JSON strings in memory (they
 * survive reloads, not restarts), so reading goes through the same parse/migrate/repair path a
 * database would.
 */

import { Context, Data, Effect, Layer, SynchronizedRef } from "effect";
import { type DashboardConfig, migrate, repair, type Specs } from "./core/config.js";

/** the store cannot be read or written (a real database can fail; the memory one does not) */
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
    /** the user's configuration as the current catalog allows it, or the default one */
    readonly get: (user: string) => Effect.Effect<Stored, StoreError>;
    /** store a whole configuration (already validated) if nobody saved since `expected` */
    readonly save: (user: string, config: DashboardConfig, expected: number) => Effect.Effect<Stored, StoreError | RevisionConflict>;
  }
>()("app/DashboardConfigStore") {
  static readonly memory = (specs: Specs, defaultConfig: DashboardConfig) =>
    Layer.effect(
      DashboardConfigStore,
      Effect.gen(function* () {
        interface Row {
          readonly json: string;
          readonly revision: number;
        }
        const rows = yield* SynchronizedRef.make<ReadonlyMap<string, Row>>(new Map());

        /** a row as the page uses it: parsed, migrated, repaired; unreadable: logged, the default */
        const read = (row: Row | undefined): Effect.Effect<Stored> =>
          row === undefined
            ? Effect.succeed({ config: repair(specs, defaultConfig), revision: 0 })
            : Effect.try(() => JSON.parse(row.json) as unknown).pipe(
                Effect.flatMap(migrate),
                Effect.map((config) => ({ config: repair(specs, config), revision: row.revision })),
                Effect.catch((error) =>
                  Effect.logWarning("dashboard config unreadable, showing the default", error).pipe(
                    Effect.as({ config: repair(specs, defaultConfig), revision: row.revision }),
                  ),
                ),
              );

        const write = (map: ReadonlyMap<string, Row>, user: string, config: DashboardConfig, revision: number) => {
          const next = new Map(map);
          next.set(user, { json: JSON.stringify(config), revision });
          return next;
        };

        return DashboardConfigStore.of({
          get: (user) => SynchronizedRef.get(rows).pipe(Effect.flatMap((map) => read(map.get(user)))),

          save: (user, config, expected) =>
            SynchronizedRef.modifyEffect(rows, (map) => {
              const actual = map.get(user)?.revision ?? 0;
              if (actual !== expected) return Effect.fail(new RevisionConflict({ expected, actual }));
              const stored = { config, revision: actual + 1 };
              return Effect.succeed([stored, write(map, user, config, stored.revision)] as const);
            }),
        });
      }),
    );
}

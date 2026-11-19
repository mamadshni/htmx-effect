# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Purpose

Sandbox for proofs of concept on our tech stack (server-rendered HTML with Effect + JSX, htmx, framework-free web components). The target product is a **fleet management tool for e-mobility**; the PoCs are meant to be used in it later. Each PoC answers a question like "does X work cleanly with htmx and server rendering?" or "which variant is more accessible?" (`/compare` pages put alternatives side by side).

Consequences when working here:

- A new experiment is its own module folder under `apps/app/src/` plus one line in `main.tsx` — and just as easy to remove.
- Build PoCs so they can be lifted into the product with little effort: keep the reusable part (component, Effect service, drawing/domain logic) separate from the playground glue (demo pages, seed data, simulators), with small explicit interfaces and no dependencies on other modules.
- Stand-ins are fine (JSON file instead of a real database, per-request bundling), but behind the interfaces the product would use (e.g. an Effect service like `ChargingDb` with typed errors), so swapping them out doesn't touch callers.
- Proven, generic UI goes into the design system, which has stricter rules (validated inputs, no htmx knowledge, tests).

## Layout

pnpm monorepo: `packages/design-system` (`@combo/design-system`, framework-free light-DOM web components) and `apps/app` (`@combo/app`, a playground: Effect HTTP server rendering JSX to HTML, driven by htmx). README.md documents every component and playground route in detail; read it before changing behaviour.

## Commands

```sh
pnpm install
pnpm dev                 # builds the design system once, then `tsx watch` the app on :3000 (PORT overrides)
pnpm test                # design-system tests (vitest browser mode, headless installed Chrome via playwright channel "chrome")
pnpm typecheck           # emits design-system .d.ts first (app imports them), then tsc --noEmit everywhere
pnpm build

pnpm --filter @combo/design-system build          # required after any design-system change; `pnpm dev` does NOT watch it
pnpm --filter @combo/design-system exec vitest run test/calendar.test.ts   # one test file
pnpm --filter @combo/design-system exec vitest run -t "name"               # tests by name
pnpm --filter @combo/app test                     # app unit tests (vitest, node): src/**/*.test.ts
pnpm --filter @combo/app seed                     # rewrite the charging seed (src/charge-curve/db/charging.json)
```

The design system has browser tests; the app has node unit tests for pure logic (e.g. `src/dashboard/layout.test.ts`). The app's charging DB working copy lives in `apps/app/.data/`; delete it to reset from the seed.

## Architecture

### Design system (`packages/design-system`)

- esbuild bundles `src/index.ts` + `src/index.css` into one IIFE `bundle/index.js` / `bundle/index.css`; `tsc` only emits types. The app serves `bundle/` at `/assets/design-system/`, so the app sees design-system changes only after a rebuild.
- `src/index.ts` side-effect-imports every element; elements register through `define()` in `src/shared.ts` (idempotent).
- Inputs: attributes and properties are kept in sync (`reflect`) and validated with the `assertIs*` helpers in `shared.ts`; an invalid value is rejected with a warning and the previous value kept. Follow this pattern for new inputs.
- Keyboard handling is **delegated at document level** (`src/keyboard/`), keyed off ARIA roles (combobox/listbox, menu/menubar/menuitem*, checkboxes in popovers), so plain markup — including markup htmx swaps in later — works without a custom element. Don't add per-element key listeners for these patterns.
- Popover forms are drafts that reset when the popover closes without saving (`src/popover/draft.ts`).
- Dates: `YYYY-MM-DD` strings in attributes/form values, `Temporal.PlainDate` (`@js-temporal/polyfill`) in JS APIs and event details. Text is English/German from `locale` or nearest `lang` (`src/messages.ts`). Components must stay unaware of htmx.
- Tests mount markup via `test/helpers.ts` (`mount`, `$`, `record` for events) against the real bundle sources.

### App (`apps/app`)

- Effect **v4** (`effect@4.0.1`): HTTP comes from `effect/http` (`HttpRouter`, `HttpServerResponse`, …), services are `Context.Service` classes, errors `Data.TaggedError` handled with `catchTag(s)`. Don't use Effect 3 / `@effect/platform` APIs.
- JSX via `tsx-to-html` (`jsxImportSource`), rendered server-side to strings; `layout.tsx` provides `Layout`/`document`.
- **Modules**: each feature is a folder under `src/` exporting an `AppModule` (`{ nav?, routes: Layer }`) registered in the list in `src/main.tsx` (which also sets nav order). Adding/removing a feature = its folder + that one line. Use `moduleAssets()` from `src/module.tsx` for a module's CSS and browser script: they're served at `/assets/<module>/styles.css` and `/assets/<module>/client.js`, and the script is **bundled by esbuild per request** (so client edits show on reload). Browser code lives in each module's `client/` folder.
- `charge-curve` (`/graph`) is the most complete example of the Effect style: `ChargingDb` service over a JSON file (Schema decode, semaphore-serialised atomic writes, typed errors mapped to 404/500 in `routes.tsx`), a background fiber simulating a wallbox, and D3 drawing code (`draw.ts`) shared by server-side first render (linkedom) and the `<charge-chart>` client element.
- Static shared assets: htmx at `/assets/htmx.js`, `apps/app/public` at `/assets/app`.

### TypeScript

Root `tsconfig.json` is a shared base only (strict, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `verbatimModuleSyntax`, no unused locals/params). Imports use `.js` extensions (nodenext in the app, bundler resolution in the design system).

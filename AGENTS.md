# AGENTS.md

Rules a fresh session needs before touching this repo. Everything here is something no tool checks for you; what Biome, `tsc` and the tests already enforce is not repeated. Run `npm run format && npm run lint && npm run check && npm test` before every commit.

## Code

- `erasableSyntaxOnly` is on, so an enum is a `const` object plus a union type — no `enum`, no `namespace`, no constructor parameter properties.
- No runtime dependencies, and `@earendil-works/pi-ai` is never imported (N1). The package has only the two peer dependencies; `proper-lockfile` is a devDependency for the lock interop tests alone, and nothing under `src/` or `entries/` imports it.
- Side effects go through injection: a boundary takes a `deps` object whose keys default to their `SYSTEM_*` implementations, and tests pass fakes through it. A new boundary follows that shape.
- The layers of roadmap §A.3 hold and each subsystem exposes one facade; `test/boundaries.test.ts` enforces the rule no tool checks — nothing outside a subsystem imports its internal files directly.
- Stateful runtime lives in a controller, never in a facade or an entry. A feature is a `FeatureSpec` run through `runFeature`, and the stateful runtime lives in the controller `create` returns — never in the host or an entry.
- A component is a `FeatureSpec` handed to `runFeature`: `settings.ts` holds its table, `feature.ts` its pi wiring, `controller.ts` is its `FeatureRuntime`; it reads settings only through `handle.config()` and never opens the files itself.
- An entry file imports only the guard, its feature's `settings.ts` and `src/version.ts`; the feature itself loads inside `start()` through a dynamic `import()`. pi exits when an extension throws while loading, so a module that throws while evaluating must throw inside the guarded `start()`, where it becomes a notice, not a dead pi. The panel's entry loads `feature.ts` rather than its facade, because the facade re-exports the whole UI: that UI (`show.ts` and everything it reaches) loads when `/cael` first runs, and the startup path must never import it statically — `test/boundaries.test.ts` holds both.
- The panel is a pure `update` and a pure `view` over `model.ts`; one binding table (`keys.ts` and each page's) is both the dispatcher and the hint line, so a hint can never name a key that does nothing. Imperative code lives in `component.ts`, `feature.ts` and `collect.ts` only; the panel learns about components and plugins through the manifest and the protocol and never imports one.
- A rule about settings — how a value resolves, how a legacy value copies — lives in `src/core` once; the panel and the plugin both call it.
- A file under `src/` or `entries/` aims for 200 lines.
- Comments explain *why* — the pi quirk, the bug a line prevents, the invariant a cache keys on — in full English sentences, never what the code does.

## Settings

- A setting exists once, as a row of a declaration table; everything else is derived from that row — validation, the panel, the generated README tables and JSON Schema. Every table's test asserts `tableProblems(table)` is empty.
- Adding a setting is: the table → `npm run gen` (the README tables and the JSON Schema are generated from the tables) → a line under `[Unreleased]` in `CHANGELOG.md` → the table's test against section I of `docs/requirements.md`. Only the first is compiler-checked; `npm run gen:check` fails when a generated file drifted.

## Tests

- `node:test` and `node:assert/strict`, run by `npm test`.
- A test name is a sentence stating the contract, prefixed by its category (`resolve:`, `store:`, `pack:`).
- Wiring is driven through `test/support/host.ts`; SGR output is asserted with `test/support/cells.ts` and `test/support/theme.ts`, never by eye.
- A test never touches the real settings file: every store is opened on a temporary directory.

## Commits, branches, releases

- `feat:` `fix:` `docs:` `test:` `refactor:` `ci:` `style:` `chore:` then a present-tense sentence as the subject; long is fine. No body unless the cause is not obvious from the subject — then `Cause` / `Fix` / `Tests` paragraphs.
- During 0.x, changes land on `main` directly; a large new feature gets its own branch.
- Every user-visible change ships with a version bump, because pi shows a package's changelog only when `package.json`'s version grows (A3).
- Releasing follows the old repository's `.agents/skills/release/SKILL.md`, copied here when M6-5 needs it.

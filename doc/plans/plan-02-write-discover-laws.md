# Plan 02: Write and discover laws

**Status: Proposed.** Sequences the [law authoring PRD](../specs/spec-law-authoring.md) (LA-1 to LA-12) with [ADR 0001](../adr/0001-public-api.md), [ADR 0003](../adr/0003-verification.md) and [ADR 0004](../adr/0004-command-runners-discovery.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). **Unit 02.2 needs unit 03.2. Unit 02.3 needs unit 06.2. The plan finishes only after units 04.1, 05.3 and 06.4.**

## Scope

**In scope:** the public declaration API, the name rule, the three validation moments, `lawTest` registration under both runners, discovery in `laws/`, every configuration error and its message, and `doc/guide/laws.md`.

**Out of scope:** the run loop and draws (plan 03), hook behavior (plan 04), repeat and shrinking (plan 05), records, duplicate names and the command (plan 06). No custom generators, weights, name override, second law directory or decorators.

## Assumptions this plan makes (flagged, not decided)

1. Files: `src/law.ts` (`Law`, `action`, `Action`, `C`), `src/gen.ts`, `src/name.ts` (name rule), `src/validate.ts` (declarations, factory results and optional method forms), `src/errors.ts`. All are flat in `src/`.
2. A generator is an instance of an internal class with a private field. `#spec in value` tells whether `Gen` created it, with no module variable.
3. Validation is a set of pure functions that return or throw a `ConfigurationError`. They do no input or output.
4. The APV items of the PRD (a limit up to `Number.MAX_SAFE_INTEGER`, a non-`Gen` input or a symbol key, `when` twice or changing between runs) are built as written.

## Unit 02.0: Trial (can change the design, can run early)

**Why first:** three APV points of LA-8 and LA-9 rest on runner behavior that nobody tried (PRD open items 5, 7 and 8). The skeleton `lawTest` is enough to try them.

- A `.test.cts` law file under node:test, and a `.test.cjs` and a `.test.cts` law file under Vitest, each loading the package with `require`.
- A `lawTest` call inside `describe` under each runner. Record the test name that each runner reports, and `t.filePath` or `ctx.task.file.filepath` there.
- Wrong entry point: `@quodlex/lexlegis/node` under Vitest (is `process.env.VITEST` set in the worker?), and `@quodlex/lexlegis/vitest` under node:test (what does importing `vitest` outside Vitest throw?).

**Tests:** throwaway fixtures in the helper of 01.3, on Node.js 22, 24 and 26.

**Observability and rollback:** record each result in this plan. If a CommonJS ending fails, stop: ADR 0004 drops that ending first. If `describe` changes the test name, stop and ask the owner before 06.2 links records to tests.

**Acceptance:** each point is shown, or the gap is recorded with the owner decision.

### Result (2026-12-10)

Run in Docker on Node.js 22.22, 24.22 and 26.15 with Vitest 5.1.2, through the helper of 01.3 and the skeleton `lawTest`. Each version gave the same result. The trial code was throwaway and is deleted. **One result is a stop point for ADR 0004 (item 1).**

1. CommonJS endings.
   - node:test, `.test.cts` with type syntax and `require`: the law runs and passes.
   - node:test, `.test.cjs`: the law runs and passes (as the ADR 0004 amendment shows).
   - Vitest, `.test.cjs` with `require('@quodlex/lexlegis/vitest')`: the law runs and passes. `require` of the ES module package works, and the runner and the entry point use one Vitest.
   - **Vitest, `.test.cts` with type syntax: the file fails to load.** Vite parses it as JavaScript and stops at the first type annotation (`RolldownError: Parse failure ... Expected ';' but found ':'`). Vitest reports a failed file with no test, exit 1. This contradicts LA-9 and ADR 0004, which list `.test.cts` as an ending that each runner runs. As the unit says, this line stops here: ADR 0004 must drop `.test.cts` for Vitest, or for both runners, or the owner must accept a documented limit, before 02.3. Not tried: a Vitest configuration that adds `.cts` to the transform. **Decided:** [ADR 0004 amendment 2](../adr/0004-command-runners-discovery.md#amendment-2-2026-12-10) drops `.test.cts` for both runners.
2. `lawTest` inside `describe`.
   - node:test: the law test keeps the law name (`inside`), nested under the suite `outer`. In a test in that block, `t.name` is the test name, `t.fullName` is `outer > probe`, and `t.filePath` is the absolute path of the law file.
   - Vitest: the JSON reporter gives the title `inside` with `ancestorTitles` `["outer"]` and `fullName` `outer inside`. In a test there, `ctx.task.name` is the test name, `ctx.task.fullName` is `laws/d.test.ts > outer > probe`, and `ctx.task.file.filepath` is the absolute path.
   - So `describe` does not change the test name. It changes only the full name. The command of 06.2 can link a record by the file path and the test name. **Owner decision before 06.2:** confirm that "test name" in ADR 0004 means the name without the `describe` titles.
3. Wrong entry point.
   - `@quodlex/lexlegis/node` under Vitest: in the worker, `process.env.VITEST` is `true` (also `VITEST_WORKER_ID` and `VITEST_POOL_ID`). The node:test test runs inside the worker and prints its own result, and Vitest then fails the file with `No test suite found`, exit 1. `lawTest` of `/node` can detect Vitest by `process.env.VITEST` and throw a configuration error that names `@quodlex/lexlegis/vitest`.
   - `@quodlex/lexlegis/vitest` under node:test: importing `vitest` does not throw. The `test` call in `lawTest` throws `Vitest failed to find the current suite...`, so the file fails, exit 1. `process.env.VITEST` is not set. `lawTest` of `/vitest` can detect this case by `process.env.VITEST` not being set, or by catching that error, and throw a configuration error that names `@quodlex/lexlegis/node`. 02.2 chooses one.

## Unit 02.1: Declarations, names and validation

**Why here:** the run loop of 03.2 calls this code.

- Keep the shape of `Law`, `action`, `Action.when` and `C` from the skeleton `src/law.ts`. Rework `C.verify` to refuse a first argument that is not `true` or `false` (LA-12).
- Rework `src/gen.ts`: argument checks of LA-3 (types, `bigint`, `Set`, string), a shallow copy of a fixed list, and the private-field generator class.
- Replace `lawName` with `src/name.ts`: the LA-7 rule, ASCII only, `_` kept, only a final `Law` removed.
- `src/validate.ts`: factory results (not a `Law`, a promise, another class, the same object), required and optional member forms (LA-1, LA-10), actions and inputs (LA-2), `when` (LA-4), declaration identity with the kind, bounds, list length and `when` presence (LA-6). Messages of LA-12, with law, action, input or method.
- Trim `src/index.ts` to the exports of ADR 0001. Remove `runLaw`, `formatReport`, `parseSeed`, `lawName`, `ConfigurationError` and `HookError` from it. Unit tests import internal modules directly.

**Tests:** `test/unit-name.test.ts` (every LA-7 example) and `test/unit-validate.test.ts` (each LA-1, LA-2, LA-3, LA-4, LA-6, LA-10 fault as a table row). Rework `test/unit-prng-seed-gen-law.test.ts` for the new messages.

**Observability and rollback:** every message starts with `lexlegis: configuration error:`. Revert.

**Acceptance:** unit tests pass, `npm run typecheck` passes, and `index.ts` exports only the ADR 0001 names.

### Result (2026-12-10)

- `src/errors.ts`: `ConfigurationError` takes the text and the places (`where`), and builds the message `lexlegis: configuration error: <places>: <text>`. `within(place)` adds a place in front, so the run adds the source and `lawTest` adds `law <name>`.
- `src/law.ts`: `Law`, `action`, `Action.when` and `C` keep their shape. `action()` checks the name, `inputs` (a plain object, no symbol key, each value a generator from `Gen`) and `call`. `when` refuses a value that is not a function and a second call. `C.verify` refuses a first argument that is not `true` or `false`, and keeps that error in case the check catches it. These checks run when `actions()` creates the action, so the result is the same configuration error as a check in `validate.ts`, with the action and input named.
- `src/gen.ts`: `InputGen` is a class with a private field. `InputGen.is` (`#spec in value`) tells whether `Gen` created a value. `Gen.int` refuses bounds that are not safe integers (also a string and a `bigint`) and names both arguments. `Gen.choice` refuses a value that is neither an array nor a function, refuses an empty array, and copies a fixed array. `genText` gives the text of a generator for messages.
- `src/name.ts`: `lawName(className)` with the LA-7 rule. It replaces `lawName` of the skeleton `src/law.ts`.
- `src/validate.ts`: factory results (not a `Law`, a promise, another class than at registration, the same object twice, a factory that throws), required and optional member forms, `runs()` and `maxActions()`, `rejections()`, the result of `actions()`, the declarations of a run against the first run (names, order, inputs, kinds, bounds, fixed list length, `when`), and the results of a condition and a computed list. Each function is pure and throws a `ConfigurationError`.
- `src/thrown.ts` (shared with 03.2): `show` gives a short text of a wrong value for these messages.
- `src/index.ts` exports only `Law`, `action`, `Action` (type), `C`, `Gen` and `InputGen` (type). `tsconfig.build.json` sets `stripInternal`, so the internal members of `Action`, `C` and `InputGen` do not appear in the declaration files.
- Tests: `test/unit-name.test.ts` (every LA-7 example and each refused name), `test/unit-validate.test.ts` (one table row for each LA-1, LA-2, LA-4, LA-5, LA-6 and LA-10 fault), `test/unit-thrown.test.ts`. `test/unit-prng-seed-gen-law.test.ts` is reworked for the new messages and the LA-3 rows. `test/behavior.test.ts`, `test/wallet.test.ts` and `test/wallet.vitest.ts` import the engine directly.
- `stryker.config.json` lists the new modules. Mutation was not run.

## Unit 02.2: Run cases and guide

**Why here:** needs the run loop and the minimum records of 03.2.

- Integration tests of LA-1 to LA-8, LA-10 and LA-12, with fixtures under `test/fixtures/la/<case>/`. Use the helper of 01.3. Each runner-dependent case runs under both runners.
- `lawTest` checks: an argument that is not a function, the registration call, the test start call, and the wrong entry point as 02.0 found.
- Type tests: `test/fixtures/la/types/` holds `// @ts-expect-error` lines for LA-1 and LA-2. `test/la-types.test.ts` runs `tsc --noEmit -p` on it.
- `doc/guide/laws.md` with each topic of the PRD documentation list. Add it to the documentation index.

**Tests:** the table below.

**Observability and rollback:** configuration error messages (LA-12). Revert.

**Acceptance:** the tests in the table pass, except the deferred assertions. The guide exists.

### Result (2026-12-10)

- `src/lawtest.ts`: `register(factory)` is the registration call. It refuses an argument that is not a function, calls the factory once, checks the result and derives the name. A factory that throws at registration makes the file fail to load with its own error. `runTest` is the test start call and the runs (see 03.2).
- Wrong entry point, as 02.0 result 3 found: `lawTest` of `@quodlex/lexlegis/node` throws a configuration error when `process.env.VITEST` is set, and `lawTest` of `@quodlex/lexlegis/vitest` throws one when it is not set. Each message names the entry point to import. The check runs at registration, so the file fails to load.
- Fixtures: `test/fixtures/la/<case>/` for `declare`, `actions`, `generators`, `condition`, `values`, `identity`, `name`, `register`, `optional` and `config-error`. Each has a `laws/base.ts` support module. The LA-8 case writes its wrong entry point file in the test, because the import differs for each runner. `la/register/vitest.config.ts` sets `testTimeout` 100 for Vitest.
- Integration tests: `test/la.cases.ts` with one function for each story, called by `test/la-<story>.node.test.ts` and `test/la-<story>.vitest.test.ts` for LA-1, LA-2, LA-3, LA-4, LA-5, LA-6, LA-7, LA-8, LA-10 and LA-12. Each runs every law file of its fixture under one runner and asserts on the records, the factory calls that the fixture writes, and the runner output for files that fail to load. The node:test file of LA-8 also shows, with `module.registerHooks`, that importing `@quodlex/lexlegis` loads neither `node:test` nor `vitest`.
- Type tests: `test/fixtures/la/types/laws/types.test.ts` holds `// @ts-expect-error` lines for a missing method, a wrong input name, wrong input types and an optional method without `override`. `test/la-types.test.ts` runs `tsc --noEmit -p` on it. The fixture imports the package by its own name, so it checks the built declaration files.
- Guide: `doc/guide/laws.md`, with each topic of the PRD documentation list. It is in the documentation index.
- Not built here: the LA-9 cases and the command assertions (02.3), and the rows of "Deferred assertions" below. LA-8 "the runner reports exactly one test" is shown by the records and the test names in the output. The exact link of a record to a reported test waits for 06.2.

## Unit 02.3: Discovery and command assertions

**Why last:** LA-9 and the exit codes need the command of 06.2 and `--json` of 06.4.

- LA-9 under the command with each runner: five endings, and a `.test.cts` file that is not a law file, subdirectories, support modules, abstract base class, a file outside `laws/`, a plain test in a law file, an `enum` under node:test.
- Add the exit code and JSON assertions of the Condition and Changed declaration cases.

**Tests:** `test/la-discovery.node.test.ts`, `test/la-discovery.vitest.test.ts`, and the case files below.

**Observability and rollback:** as 02.2.

**Acceptance:** LA-9 passes, and both cases match the specification in full under each runner.

### Result (2026-12-10)

- No library code changed. Discovery is the command of 06.2 (`src/cli/discover.ts`).
- Fixture: `test/fixtures/la/discovery/`. One law for each of the five endings: `laws/top.test.ts`, `laws/sub/mts.test.mts`, `laws/sub/mjs.test.mjs`, `laws/sub/deep/js.test.js` and `laws/cjs.test.cjs` (with `require`). `laws/support/base.ts` is a support module with an abstract base class `CountingLaw` and no `lawTest` call. `laws/ignored.test.cts` and `outside/outside.test.ts` note that they were loaded and throw.
- Tests: `test/la-discovery.node.test.ts` and `test/la-discovery.vitest.test.ts` call `laDiscovery` in `test/la.cases.ts` (3 cases each): the command finds exactly the five laws (`cjs`, `js`, `mjs`, `mts`, `top`), exit 0, and loads neither the `.test.cts` file nor the file outside `laws/`; a plain test in a law file gives exit 2 and no JSON file; a law file with an `enum` fails to load under node:test (exit 2, no JSON file) and runs under Vitest (exit 0). The `describe` case of LA-8 and RP-1 is in `test/cli/rp-command.*.test.ts` (06.2).
- Condition case: `laCondition` now also runs the command with `--law=condition` on `la/condition`: exit 0, and the JSON file lists `condition` as passed. The fixture also holds the vacuous law `never` and the error laws of LA-4, so `--law` selects the case.
- Changed declaration case: `laIdentity` now also runs the command with `--law=changed_declaration` on `la/identity`: exit 2, no JSON file, and standard error names the configuration error of that law.
- Commands: see the definition of done of the step 12 batch in unit 08.2 of [plan 08](plan-08-law-protection.md).

## Deferred assertions

In this plan, `*` in a file name stands for `node` and `vitest`: one file for each runner.

| Assertion | Added in | Test file |
| --- | --- | --- |
| LA-3: `beforeRun` and `given` ran before a generator error in `actions` | 04.1 (done) | `test/la-generators.*.test.ts` |
| LA-10 and LA-12: no hook before the first run, `afterRun` after a configuration error in a run | 04.1 (done; also in `test/la-optional.*.test.ts`) | `test/la-config-error.*.test.ts` |
| LA-12: no repeat and no shrinking after a configuration error | 05.3 (done) | `test/la-config-error.*.test.ts` |
| LA-12: exit code 2 and no JSON file for each configuration error | 06.4 (done) | `test/la-config-error.*.test.ts` |
| Condition exit 0. Changed declaration exit 2 and no JSON file | 02.3 (done) | `test/la-condition.*.test.ts`, `test/la-identity.*.test.ts` |

## Story and test file table

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| LA-1 | `test/la-declare.node.test.ts`, `test/la-declare.vitest.test.ts`, `test/la-types.test.ts` | 02.1, 02.2 | 02.2 |
| LA-2 | `test/la-actions.node.test.ts`, `test/la-actions.vitest.test.ts`, `test/la-types.test.ts` | 02.1, 02.2 | 02.2 |
| LA-3 | `test/la-generators.node.test.ts`, `test/la-generators.vitest.test.ts` | 02.1, 02.2 | 04.1 |
| LA-4 | `test/la-condition.node.test.ts`, `test/la-condition.vitest.test.ts` | 02.1, 02.2 | 02.3 |
| LA-5 | `test/la-values.node.test.ts`, `test/la-values.vitest.test.ts` | 02.1, 02.2 | 02.2 |
| LA-6 | `test/la-identity.node.test.ts`, `test/la-identity.vitest.test.ts` | 02.1, 02.2 | 02.3 |
| LA-7 | `test/la-name.node.test.ts`, `test/la-name.vitest.test.ts` | 02.1, 02.2 | 02.2 |
| LA-8 | `test/la-register.node.test.ts`, `test/la-register.vitest.test.ts` | 02.0, 02.2 | 02.2 |
| LA-9 | `test/la-discovery.node.test.ts`, `test/la-discovery.vitest.test.ts` | 02.3 | 02.3 |
| LA-10 | `test/la-optional.node.test.ts`, `test/la-optional.vitest.test.ts` | 02.1, 02.2 | 02.2 |
| LA-11 | No test of its own. The PRD keeps the number free, and RP-4 owns the rule (`test/cli/rp-duplicate.*.test.ts`, plan 06) | none | 06.2 |
| LA-12 | `test/la-config-error.node.test.ts`, `test/la-config-error.vitest.test.ts` | 02.1, 02.2 | 06.4 |

## Conformance cases owned

| Case | Story | Test file |
| --- | --- | --- |
| Condition | LA-4 | `test/la-condition.node.test.ts`, `test/la-condition.vitest.test.ts` |
| Changed declaration | LA-6 | `test/la-identity.node.test.ts`, `test/la-identity.vitest.test.ts` |

## Security review

A law is developer code with the same trust as a test. There is no untrusted input. The risk is a false pass. LA-1, LA-6, LA-10 and LA-12 guard against it: a wrong declaration gives a configuration error, never a `TypeError` from inside the library. The name rule refuses `$` and letters outside ASCII, so a name cannot hold a control character. LA-9 lists the files that no runner loads. The guide states each one, and only approval (plan 08) guards them.

## Compatibility and rollout

New public API with no users. Removing the extra skeleton exports from `index.ts` breaks nobody, because nothing is released. A later change needs an ADR. Names can change while the specification is a draft.

## Open items for the owner

1. Accept the PRD APV items 1 to 4 as built.
2. Closed: PRD open item 11 is decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). This plan builds those cases as configuration errors.
3. If 02.0 shows that a CommonJS ending fails under a runner, ADR 0004 must drop it before 02.3.

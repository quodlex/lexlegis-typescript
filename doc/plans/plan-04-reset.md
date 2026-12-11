# Plan 04: Reset state between runs

**Status: Proposed.** Sequences the [reset PRD](../specs/spec-reset.md) (HK-1 to HK-8) with [ADR 0001](../adr/0001-public-api.md), [ADR 0003](../adr/0003-verification.md), [ADR 0004](../adr/0004-command-runners-discovery.md) and [ADR 0005](../adr/0005-time-limit.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). **Needs 03.2 and 06.1 first. Finishes only after plans 05 and 06.**

## Scope

**In scope:** `beforeRun` and `afterRun`, their order and pairing, hook failures, the stop file, the `HookError` message, the core without a framework or a database, and `doc/guide/reset.md`.

**Out of scope:** the `pg` adapter (plan 07). No hook registration, hooks around one action or one law, hook arguments, retry, time limit for one hook, or reset for laws that run at the same time.

**Cut order:** HK-4 first. Class inheritance does the work, so only its tests go.

## Assumptions this plan makes (flagged, not decided)

1. Hooks are called only by the one run function of 03.2 (`src/run.ts`). The skeleton already calls both hooks there, and its order is kept. Its message form and the lost run failure are reworked.
2. `HookError` stays in `src/errors.ts` and is not exported (ADR 0001). Its `cause` is the thrown value.
3. The stop file code is in `src/lawtest.ts`. Unit 06.1 adds the check. This plan adds the write.
4. Database fixtures use `node:sqlite`, so the package gets no dependency (PRD APV). Unit 04.0 confirms it.

## Unit 04.0: Trial (can change the design, can run early)

**Why first:** five points of HK-5, HK-6 and HK-7 rest on runner behavior that nobody tried.

- Under Vitest 5, a hook that calls `process.exit(0)`: does it throw inside the awaited hook?
- Under node:test, a hook that starts a promise that rejects and does not await it, in a law that passes: does the runner fail the law test or report an error outside a test (PRD APV 6)?
- Under each runner, a failed test whose error has a `cause`: does the output show the cause and its stack (PRD APV 5)?
- Under node:test, a hook that awaits a promise that never settles while nothing keeps the process alive: does the runner end the test (documented limit 4)?
- `node:sqlite` on Node.js 22, 24 and 26: one connection holds an open transaction while a second connection commits a row. Record lock errors (PRD testing notes).

**Tests:** throwaway fixtures with the skeleton `lawTest`.

**Observability and rollback:** record each result in this plan. If SQLite locks block the HK-7 case, use two database files or record the gap and ask the owner. If `process.exit` in a Vitest hook ends the worker, the record stays `started`: the exit code is still 2, and only the HK-5 text changes.

**Acceptance:** each point is shown, or the gap is recorded.

### Result (2026-12-10)

Run in Docker on Node.js 22.22, 24.22 and 26.15 with Vitest 5.1.2, through the helper of 01.3 and the skeleton `lawTest`. The trial code was throwaway and is deleted. No result changes an ADR. Two results change the text of the PRD (items 3 and 4).

1. `process.exit(0)` in `beforeRun` under Vitest: the call throws inside the awaited hook. The skeleton gives a `HookError` for `beforeRun`, the test fails, exit 1. The worker does not end. All three versions.
2. A promise that `beforeRun` starts and does not await, which rejects, in a law that passes:
   - node:test: the law test passes. The runner then fails the file with "generated asynchronous activity after the test ended ... triggered an unhandledRejection event", exit 1. So the runner reports it outside the law test (PRD APV 6), and the command gives exit 2 by the ADR 0004 rule for an error outside a test.
   - Vitest: the law test passes. Vitest reports `Unhandled Rejection` with the hook in the stack, exit 1.
3. A failed test whose error has a `cause` (PRD APV 5):
   - Vitest: shows `Caused by: TypeError: inner cause message` with its location, on all three versions.
   - node:test with the `spec` reporter: shows `[cause]: TypeError: inner cause message` with its stack, on all three versions.
   - **node:test with the TAP reporter shows only the outer message and stack, not the cause.** TAP is the default of Node.js 22 when the output is not a terminal, as in CI. The guide must say this, or `lawTest` must put the cause text in the message. APV 5 holds only for the `spec` reporter.
4. `beforeRun` awaits a promise that never settles, and nothing keeps the process alive (documented limit 4):
   - Node.js 22: node:test cancels the test at once with "Promise resolution is still pending but the event loop has already resolved", exit 1.
   - **Node.js 24 and 26: the process does not end.** Both `node --test` and a plain `node` of the file waited until `timeout` stopped them after 30 seconds. The message above appeared only then. Limit 4 says "If the event loop empties, node:test ends the test" (APV). That is true only on Node.js 22. Exit code 2 under the command still comes from the time limit of ADR 0005. The text of limit 4 and of the guide must change.
5. `node:sqlite`, one connection with an open transaction and a second connection that commits a row (journal modes `delete` and `wal`, `BEGIN` and `BEGIN IMMEDIATE`):
   - Once the first connection has written in its transaction, or used `BEGIN IMMEDIATE`, the second connection gets `ERR_SQLITE_ERROR` (code 5) `database is locked` at once. A busy timeout of 200 milliseconds only waits, then gives the same error.
   - With a plain `BEGIN` and no write yet, the second connection commits. The first connection then writes, sees both rows, and its `ROLLBACK` keeps the committed row.
   - Two database files: the second connection commits in its own file while the first holds its transaction. After the rollback, the first file has 0 rows and the second has 1.
   - Node.js 22 prints `ExperimentalWarning: SQLite is an experimental feature` on standard error. Node.js 24 and 26 do not.
   - So the HK-7 case uses two database files, or commits the second row before the reset connection writes. 04.5 chooses one.

## Unit 04.1: Hooks in the search

**Why first:** every other unit builds on the call order.

- Order: factory, `beforeRun`, `given`, `actions`, checks and steps, `afterRun`. `afterRun` runs after any failed run, a configuration error in a run, and a failed `beforeRun`. No hook for the two factory calls outside runs, for a factory that throws in a run, or for an error before the first run.
- HK-1 (without `--law`, exit code and database criteria), HK-2, HK-4, HK-8 (imports and `package.json`).
- The deferred hook assertions of plans 02 and 03.

**Tests:** `hk-hooks`, `hk-cleanup`, `hk-shared` and `hk-core` integration tests. Fixtures write their hook calls to a file that the test names.

**Observability and rollback:** a run failure survives a successful `afterRun`. Revert.

**Acceptance:** those tests pass under the runners in the table.

### Result (2026-12-10)

- The order of the skeleton is kept: factory, `beforeRun`, `given`, `actions`, checks and steps, `afterRun`, in the one run function `runOnce` of `src/run.ts`. `afterRun` runs after a failed run, a configuration error in a run and a failed `beforeRun`. A factory that throws or gives a wrong value in the call for a run gets no hook. The registration and test start objects get no hook. An error before the first run calls no hook. No library code changed for this unit except the hook failure rework of 04.2.
- Fixtures: `test/fixtures/hk/hooks/` (the Hooks case, the order of async parts with timers of 10 milliseconds, a field that `beforeRun` sets, sync and async hooks, no hook or one hook, the probe objects, `runs()` 0), `hk/cleanup/` (each failing part of HK-2, a changed declaration, `rejections()` that throws in a run, a factory that throws or gives a wrong value in a run) and `hk/shared/` (HK-4).
- Tests: `test/hk.cases.ts`, called by `test/hk-hooks.node.test.ts` and `test/hk-hooks.vitest.test.ts` (2 cases each, the second with an invalid `LEXLEGIS_SEED`), `test/hk-cleanup.node.test.ts` and `test/hk-cleanup.vitest.test.ts` (1 case each), `test/hk-shared.node.test.ts` (1 case) and `test/hk-core.node.test.ts` (2 cases: the imports of the built core, and `package.json`).
- Deferred assertions of plans 02 and 03 added here: LA-3 (`beforeRun` and `given` ran before the generator error, `afterRun` after it), LA-10 (no hook before the first run, `afterRun` after the error of `rejections()` in the first run), LA-12 (`afterRun` after a configuration error in a run), EX-4 (hook order around the run) and EX-5 (no hook for a factory that throws in a run). The fixtures `la/generators`, `la/optional`, `la/config-error`, `ex/search` and `ex/limits` note their hook calls. EX-5 now expects exit code 1, because its fixture has a law that does not run.
- Not built here: the HK-1 criteria with `--law`, the exit code and the database (see "Deferred assertions" below).

## Unit 04.2: Hook failures in the search

**Why second:** needs the call sites of 04.1.

- A hook that throws or rejects with any value is a hook failure, also a rejection entry or an `AssertionError`. Stop the law. The record is `did not run` with the cause, and keeps a run failure if one exists.
- `HookError` text of HK-6: law, hook, run number, constructor name and message, the text fallback, both hooks on two lines, a configuration error on the next line, and the seed.
- Under Vitest, an `expect` in a hook is not a verification.

**Tests:** HK-5 and HK-6 without the repeat, shrinking and command criteria. `test/unit-hook-message.test.ts` for the message builder.

**Observability and rollback:** the message names law, hook, run number and cause.

**Acceptance:** the status, record, `afterRun`, kept failure and message tests pass.

### Result (2026-12-10)

- `src/run.ts`: a hook that throws or rejects with any value is a hook failure. `runOnce` calls both hooks, then throws a `HookError` whose message has one line for each failed hook, `beforeRun` first: `lexlegis: hook failure: law <name>, <hook>, run <n>: <text>`. The text is `<constructor name>: <message>`, `<typeof>: <String(value)>`, or `<typeof>: the value could not be converted to text`. A configuration error of the same run follows on the next line with the law name. The `cause` is the first value that a hook threw. The run number is the count of runs that the law started. The law name comes from the new `name` field of `Ctx`.
- `src/errors.ts`: `HookError` takes the message, the cause and the outcome of the run body. `run` and `found` are not enumerable, so a runner that prints the error does not print them.
- `src/engine.ts`: when a search run failed and then a hook failed, the `HookError` keeps that failure (`found`). A hook failure during shrinking keeps the unshrunk failure of the search run, as before. Unit 04.3 changes this to the best sequence.
- `src/lawtest.ts`: a hook failure gives the record `did not run`, with the hook failure lines as the cause, the seed, and the kept failure (reason, message, steps, runs) if one exists. The test fails with the `HookError`. Its message is the hook failure lines, then `failure before the stop (<reason>), seed <seed>, <n> runs` with the failure block, or else `seed <seed>`, then the `caused by:` lines of the cause chain, all escaped.
- Under Vitest, the counter of `expect` calls is read only around each check, so an `expect` in a hook is not a verification. The test shows it.
- Fixtures: `test/fixtures/hk/failure/` (throws and rejects in each hook, `undefined`, a string, a class in `rejections()`, an `AssertionError`, a failure found before the hook failed, the Failed hook case, and `process.exit(0)` in `beforeRun` in its own file), `hk/failure-vitest/` (a failed and a passing `expect` in a hook) and `hk/message/` (each HK-6 form, the cause chain, both hooks, a configuration error and a control character).
- Tests: `test/hk-failure.node.test.ts` (1 case) and `test/hk-failure.vitest.test.ts` (2 cases), `test/hk-message.node.test.ts` and `test/hk-message.vitest.test.ts` (1 case each), and `test/unit-hook-message.test.ts` (4 cases).
- Found: `process.exit(0)` in a hook under node:test ends the file. The record stays `started` with its seed. Under Vitest, `process.exit` throws, which is a hook failure. Both match HK-5.
- Found: a runner prints the `cause` of the failed test itself, without escaping, so a control character in a hook error still reaches the output of a plain runner through that print. The text of lexlegis has no raw control character. This is the "runner output stays raw" rule of RP-6. The report guide must say it (plan 09).
- Not built here: the repeat, shrinking and command criteria (see "Deferred assertions" below).

#### Definition of done of the batch (06.1, 04.1, 04.2)

Run in Docker with `NODE_CPUS=4`. `package.json` did not change, so `npm ci` was not run.

| Command | Node.js 22 | Node.js 24 | Node.js 26 |
| --- | --- | --- | --- |
| `npm run typecheck` | | passes | |
| `npm run lint` | | passes | |
| `npm test` | 175 of 175 pass | 175 of 175 pass | 175 of 175 pass |
| `npm run test:vitest` | 2 of 2 pass | 2 of 2 pass | 2 of 2 pass |
| `npm run build` | | passes | |

## Unit 04.3: Repeat, shrinking and replay

**Why here:** needs 05.2 and 05.3. Plan 05 stops the candidates after a hook failure. This unit checks the hook side.

- HK-3. The best sequence so far survives a hook failure. A run with a hook failure is never accepted. The run number counts repeat and shrinking runs.

**Tests:** `test/hk-shrink.node.test.ts`, and the added rows in `test/hk-failure.*.test.ts` and `test/hk-message.*.test.ts`.

**Observability and rollback:** the output shows the hook failure, then the best sequence and its seed.

**Acceptance:** those tests pass.

### Result (2026-12-10)

- No more library code than plan 05 built: the repeat and each candidate call `runOnce`, so both hooks run in every run, the run number counts them, and a run with a hook failure stops shrinking and is never accepted. `src/engine.ts` keeps the search failure after a hook failure in the repeat, and the best sequence after a hook failure in shrinking.
- Fixtures: `test/fixtures/hk/shrink/` (a store outside the law that both hooks reset), `ShrinkHookLaw` in `hk/failure/` (afterRun fails in the fifth run after the first failure) and `RepeatHookLaw` in `hk/message/` (afterRun fails in the repeat, run 2).
- Tests: `test/hk-shrink.node.test.ts` (HK-3: hook counts equal `runs` in two executions with one seed, and the replay gives the same failure and steps), and new rows in `hkFailure` (no run after the hook failure, the record and output keep the best sequence so far and its run, the run number of a shrinking run) and `hkMessage` (run 2 for the repeat, then the failure of the search run) of `test/hk.cases.ts`, under each runner.
- DB-1 (plan 07, waiting for 05.3): `test/db/rollback.test.ts` has the case "search, repeat, shrink and replay runs see no earlier row". The fixture notes the rows at the start of each run; every run of the failing laws found 0, the count of notes equals `runs`, and a second execution with the same seed gives the same failures.

#### Definition of done of the batch (05.0 to 05.4, 04.3)

Run in Docker with `NODE_CPUS=4`. `package.json` did not change, so `npm ci` was not run.

| Command | Node.js 22 | Node.js 24 | Node.js 26 |
| --- | --- | --- | --- |
| `npm run typecheck` | | passes | |
| `npm run lint` | | passes | |
| `npm test` | 196 of 196 pass | 196 of 196 pass | 196 of 196 pass |
| `npm run test:vitest` | 2 of 2 pass | 2 of 2 pass | 2 of 2 pass |
| `npm run build` | | passes | |
| `scripts/db-test.sh` (`npm run test:db`) | | 49 of 49 pass | |
| `npm audit --omit=dev --audit-level=low` | | 0 vulnerabilities | |
| `npm audit --audit-level=high` | | passes (2 moderate, `minimatch` in dev tools) | |

The compose stack was removed with `down -v`; no container or network of `lexlegis-db` remained.

## Unit 04.4: Stop file and command

**Why here:** needs 06.2 to 06.5.

- Write the stop file: a temporary file, then `fs.linkSync` to `stop`. `EEXIST` means that another law won. Any other error is a record error.
- A later law reads the name and records `did not run`. An unselected law stays `filtered` and calls no factory and no hook.
- The `--law` and exit code criteria of HK-1, the command criteria of HK-5, and the packed install of HK-8 through `npx --no -- lexlegis --runner=node`.

**Tests:** the added rows in `test/hk-hooks.*.test.ts`, `test/hk-failure.*.test.ts` and `test/hk-core.node.test.ts`. With `sequence.concurrent`, laws of one Vitest file still run one at a time, so the first hook failure stops the second (ADR 0004 amendment 5).

**Observability and rollback:** a stopped law names the law with the hook failure.

**Acceptance:** the Hooks and Failed hook cases pass in full under each runner.

### Result (2026-12-10)

- `src/lawtest.ts`: after a hook failure, with a report directory, `writeStop` writes the law name to a temporary file `<random>.stop` (mode 0600) and links it to `stop` with `fs.linkSync`. `EEXIST` means that another law won. Any other error is a record error, `lexlegis: record error: law <name>: <cause>`, which fails the test; the record then stays `started`. The temporary file is removed in every case. The command reads only `.json` files, so it never reads the temporary file. The read of 06.1 and the `--law` filter before it are unchanged.
- Fixtures: `test/fixtures/hk/stop/` (a law that fails its check, a law whose `beforeRun` fails and a later law in `a-stop.test.ts`, a later law in `b-other.test.ts`, and a `vitest.config.mjs` whose sequencer runs files in name order, because Vitest does not) and `test/fixtures/hk/stop-plain/` (two laws whose `beforeRun` fails after 20 ms in one file with `sequence.concurrent`, and a law whose `beforeRun` makes the report directory read-only).
- Tests, in `test/hk.cases.ts`:
  - `hkHooks`: the Hooks case under the command with `--law=counts` exits with 0, and the JSON file lists it with 20 runs. The laws that `--law` does not select call no hook and no factory after registration (`test/hk-hooks.*.test.ts`).
  - `hkFailure`: under the command a hook failure stops the later law of the same file and the law of the other file. Each records `did not run` with the name of the law in the stop file, calls no factory after registration and no hook, and the text report shows `DID NOT RUN`. The earlier failure stays in the report. Exit 2 and no JSON file. With `--law=hook_fails`, the other laws stay `filtered`. The Failed hook case and `process.exit(0)` in a hook exit with 2 and write no JSON file. A stop file that cannot be created is a record error. Under Vitest only: with `sequence.concurrent` the first hook failure still stops the second law of the file, and no temporary file remains (`test/hk-failure.*.test.ts`).
  - `hkCore`: `npm pack`, then `npm install --offline` of the tarball in a new project with no Vitest and no database package, and a law with hooks that keep state in memory through `npx --no lexlegis --runner=node`: exit 0, both hooks ran in each of 5 runs (`test/hk-core.node.test.ts`).
  - Note: [ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10) replaced this form with `npx --no -- lexlegis`. The test now passes `--runner=node` for real and shows that it took effect.
- Changed tests: the plain runner tests of `hkFailure` and `hkMessage` give each run a report directory, so the first hook failure now stops the other laws of the fixture. They now run each law alone with `LEXLEGIS_LAW` (a first run finds the names) and join the results. The assertions are unchanged.


## Unit 04.5: Database form

**Why here:** the HK-1 transaction criterion and the HK-7 second connection need a real database, after 04.0.

- A hand-written reset with `node:sqlite` in fixture laws: `BEGIN` in `beforeRun`, `ROLLBACK` in `afterRun`. Not the `pg` adapter.

**Tests:** the database rows of `test/hk-hooks.node.test.ts` and `test/hk-limits.node.test.ts`.

**Observability and rollback:** test output. Revert.

**Acceptance:** no run sees an earlier row, and the committed row of a second connection remains.

### Result (2026-12-10)

- No library code. The fixtures write the reset by hand with `node:sqlite`: `BEGIN` in `beforeRun`, `ROLLBACK` and `close` in `afterRun`.
- Choice of 04.0 item 5: one database file, and the second connection commits before the reset connection writes. The HK-7 law has one action in each run (`maxActions` 1), and that action commits a row through a second connection first, then writes through the reset connection. The law reads the committed rows through a short third connection, because a read on the reset connection would hold a lock that stops the second connection.
- Fixtures: `test/fixtures/hk/database/` (HK-1: 10 runs that each note the rows they see at the start, then insert rows) and `test/fixtures/hk/limits/laws/remains.test.ts` (HK-7: a module variable, a file and a committed row of a second connection).
- Tests: `hkDatabase` in `test/hk-hooks.node.test.ts` (every run starts with 0 rows, some runs wrote rows, and the file holds no row of the law at the end) and the first case of `hkLimits` in `test/hk-limits.node.test.ts` and `test/hk-limits.vitest.test.ts` (at the start of each run the module variable, the lines of the file and the committed rows of the second connection count every earlier change, and the reset connection's rows are gone). `node:sqlite` also loads under Vitest, so the HK-7 case runs under each runner.
- Node.js 22 prints an experimental warning for `node:sqlite`. No test matches on it.

## Unit 04.6: Reset page

**Why last:** the page states the behavior of all earlier units.

- `doc/guide/reset.md` with every fact and table row of HK-7, documented limits 1 to 4 with their exit codes, and the example of the PRD. Link the specification. Add it to the documentation index.

**Tests:** `test/hk-limits.*.test.ts` reads the page, shows that a module variable and a file remain, and runs the unawaited rejection case of HK-7 under each runner.

**Observability and rollback:** the page is the user view of the limits.

**Acceptance:** HK-7 tests pass.

### Result (2026-12-10)

- `doc/guide/reset.md`: the hooks and their order, the example of the PRD, every fact of HK-7 with the three undetected cases of HK-4, what happens when a hook fails (HK-5, HK-6), the table of what remains after a run, and documented limits 1 to 4 with their exit codes. It links the Reset section and the open question of the specification. It is in the documentation index.
- Fixture: `test/fixtures/hk/limits/laws/unawaited.test.ts` (`afterRun` starts a promise that rejects after a timer and does not await it, in a law that passes).
- Tests: `hkPage` in `test/hk-limits.node.test.ts` reads the page and checks each fact, each table row, the four limits and their exit codes, the example and the link. `hkLimits` runs the unawaited rejection case under the command with each runner: exit 2, no JSON file, and the rejection text on standard error. The page test runs under node:test only, because the page does not depend on the runner.
- Commands: see the definition of done of the step 12 batch in unit 08.2 of [plan 08](plan-08-law-protection.md).

## Deferred assertions

In this plan, `*` in a file name stands for `node` and `vitest`.

| Assertion | Added in | Test file |
| --- | --- | --- |
| HK-1: a law that `--law` does not select calls no hook. The Hooks case exits with code 0 under the command | 04.4 (done) | `test/hk-hooks.*.test.ts` |
| HK-1: hooks that roll back a transaction | 04.5 (done) | `test/hk-hooks.node.test.ts` |
| HK-3, and HK-5 and HK-6 in the repeat and in shrinking: no run after a hook failure, the best sequence so far, the run number of repeat and shrinking runs | 04.3 (done) | `test/hk-shrink.node.test.ts`, `test/hk-failure.*.test.ts`, `test/hk-message.*.test.ts` |
| HK-5: a later law finds the stop file that a hook failure wrote, in the same file and in another file. An unselected law stays `filtered`. A stop file that cannot be created is a record error. With `sequence.concurrent`, the first hook failure in one Vitest file still stops the second law | 04.4 (done) | `test/hk-failure.*.test.ts` |
| HK-5: exit code 2 and no JSON file for the Failed hook case, for a hook failure after a failed law, and for `process.exit(0)` in a hook | 04.4 (done) | `test/hk-failure.*.test.ts` |
| HK-8: the packed install through `npx --no -- lexlegis --runner=node` | 04.4 (done) | `test/hk-core.node.test.ts` |

## Story and test file table

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| HK-1 | `test/hk-hooks.node.test.ts`, `test/hk-hooks.vitest.test.ts` | 04.1, 04.4, 04.5 | 04.5 |
| HK-2 | `test/hk-cleanup.node.test.ts`, `test/hk-cleanup.vitest.test.ts` | 04.1 | 04.1 |
| HK-3 | `test/hk-shrink.node.test.ts` | 04.3 | 04.3 |
| HK-4 | `test/hk-shared.node.test.ts` | 04.1 | 04.1 |
| HK-5 | `test/hk-failure.node.test.ts`, `test/hk-failure.vitest.test.ts` | 04.2, 04.3, 04.4 | 04.4 |
| HK-6 | `test/hk-message.node.test.ts`, `test/hk-message.vitest.test.ts` | 04.2, 04.3 | 04.3 |
| HK-7 | `test/hk-limits.node.test.ts`, `test/hk-limits.vitest.test.ts` | 04.5, 04.6 | 04.6 |
| HK-8 | `test/hk-core.node.test.ts` | 04.1, 04.4 | 04.4 |

## Conformance cases owned

| Case | Story | Test file |
| --- | --- | --- |
| Hooks | HK-1 | `test/hk-hooks.node.test.ts`, `test/hk-hooks.vitest.test.ts` |
| Failed hook | HK-5 | `test/hk-failure.node.test.ts`, `test/hk-failure.vitest.test.ts` |

## Security review

Hooks are developer code that can destroy data. The library does not check which database a hook uses, so the page says to use a disposable one. A hook error can hold credentials, and the library shows it as written. The page says so, and plan 06 escapes control characters in it. The stop file lives in the temporary report directory of the command (mode 0700). It holds a law name, which the output escapes. A hook that never settles ends only at the time limit of the command.

## Compatibility and rollout

Laws without hooks keep working. Under a plain runner, other laws continue after a hook failure (documented limit 1). If the stop file cannot be written, the command exits with 2.

## Open items for the owner

1. Accept the PRD APV items 1 to 6, or the changes that 04.0 records.
2. `node:sqlite` prints an experimental warning on Node.js 22. Tests must not match on that text.

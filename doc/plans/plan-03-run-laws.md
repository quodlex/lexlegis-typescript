# Plan 03: Run laws and find failures

**Status: Proposed.** Sequences the [execution PRD](../specs/spec-execution.md) (EX-1 to EX-12) with [ADR 0001](../adr/0001-public-api.md), [ADR 0002](../adr/0002-own-generation-and-shrinking.md) and [ADR 0003](../adr/0003-verification.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). Needs 02.1 for unit 03.2. The command assertions wait for plan 06.

## Scope

**In scope:** generators and draws, action selection, the run loop, limits, rejections, thrown values and their messages, `C` and the verification count under each runner, vacuity, and `doc/guide/execution.md`.

**Out of scope:** hooks (plan 04), seed validation, repeat and shrinking (plan 05), full records, reports and the command (plan 06). No weights, custom generators, timeout for each law, parallel runs, coverage statistics or limit options.

## Assumptions this plan makes (flagged, not decided)

1. Files: `src/draw.ts`, `src/run.ts` (the one run function), `src/engine.ts` (limits, search, vacuity), `src/thrown.ts` (message of a thrown value, `AssertionError` test), `src/record.ts` (record types, as ADR 0004 names it), `src/lawtest.ts` (the glue that both runner entry points call).
2. One run function serves search, repeat, shrinking and replay (RS-7 and HK-3 need it). Add no unused parameter for later plans.
3. The engine takes the environment lookup, the source of new seeds and an optional assertion counter as arguments. Only `src/lawtest.ts` and the runner entry points touch `process.env`, `crypto` or a runner. The skeleton reads `process.env` inside `engine.ts`; that goes.
4. The PRD APV choices 1 to 7 are built as written.

## Unit 03.0: Trial (can change the design, can run early)

**Why first:** EX-8 and RP-3 rest on an untried Vitest fact (PRD APV 7, RP open item 7).

- Under Vitest 5, an action that calls `process.exit(0)`: does the call throw inside the awaited promise, or does the worker end?
- Under Vitest, `expect.getState().assertionCalls` read before and after an `async` check that awaits between two `expect` calls.
- Under node:test and Vitest, a check that calls `c.verify` in a timer after the check settled: what each runner reports.

**Tests:** throwaway fixtures with the skeleton `lawTest`, on Node.js 22, 24 and 26.

**Observability and rollback:** record each result in this plan. If `process.exit` ends the Vitest worker, EX-8, RP-3 and the language limits table change: the record stays `started` and the exit code is 2. Tell the owner, who changes the PRDs.

**Acceptance:** each point is shown, or the gap is recorded.

### Result (2026-12-10)

Run in Docker on Node.js 22.22, 24.22 and 26.15 with Vitest 5.1.2, through the helper of 01.3 and the skeleton `lawTest`. Each version gave the same result. The trial code was throwaway and is deleted. **One result needs an owner decision (item 3, Vitest).**

1. `process.exit(0)` in an action.
   - Vitest: the call throws inside the awaited promise (`Error: process.exit unexpectedly called with "0"`). The action catches it, and the law fails with reason `error` and its steps, exit 1. The worker does not end. EX-8 and RP-3 stay as written.
   - node:test (for comparison): the child process ends. The file is reported as passed, exit 0, as ADR 0004 already records.
2. `expect.getState().assertionCalls` around an `async` check that awaits between two `expect` calls: 0 before, 2 after. The count works for one test at a time.
   - Found: the count is shared by tests that run at the same time. With two `test.concurrent` tests, each saw the `expect` calls of the other (4, where each made 1 or 3). A law test that runs at the same time as another test, for example with `sequence.concurrent` or `describe.concurrent`, can count a verification that it did not make. 03.2 should register the law test so that it never runs at the same time as another test (for example with `test.sequential`), or the guide states the limit. This is not a change of EX-9.
3. `c.verify` in a timer after the check settled.
   - `c.verify(false)` in the timer: both runners pass (exit 0). The skeleton ignores the call, as EX-9 says.
   - A throw in a timer after the test ended: node:test fails the file with "generated asynchronous activity after the test ended", exit 1, for every delay tried (0, 10, 50 and 300 milliseconds).
   - **Vitest:** with a delay of 0, Vitest reports an unhandled error, exit 1. With 10 milliseconds or more after the last test of the run, Vitest ends first, reports nothing and exits with 0. Under plain `vitest run`, a late throw can be lost. EX-8 says that RP-3 gives exit code 2 for a timer throw. That holds only if the runner reports the error. The 06.0 trial saw such an error in the `errors` argument of `onTestRunEnd` while the run was still active. The command case with a delay after the last test is not tried. **Owner decision:** record this as a documented limit of Vitest, or ask 06.3 to show the command case before EX-8 keeps its Vitest criterion.

## Unit 03.1: Generators

**Why here:** the run loop draws from them.

- Keep `src/prng.ts` (splitmix64, `below` with rejection sampling) and its tests.
- Rework `src/draw.ts`: keep the int, bool and choice draws. Bring the string draw to ADR 0002 (0 to 32 code points, empty 1 in 5, the fixed set of other characters with a character outside the Basic Multilingual Plane and NUL). No `-0`.

**Tests:** keep and extend `test/unit-draw.test.ts`: bounds, special values, the full safe range, `isWellFormed`, and a fixed draw sequence for a fixed seed.

**Observability and rollback:** a change of the fixed sequence fails the test. Such a change needs a release note.

**Acceptance:** unit tests pass on the three versions.

### Result (2026-12-10)

- `src/prng.ts` and `src/draw.ts` are kept. The string draw already met ADR 0002: 0 to 32 code points, the empty string 1 in 5, and a fixed set of other characters that holds NUL, control characters and a character outside the Basic Multilingual Plane. `Gen.int` now turns `-0` into `0`, so no draw gives `-0`. The fixed draw sequences of the existing tests did not change.
- Tests: `test/unit-draw.test.ts` adds the full safe range (negative, positive and both bounds), no `-0`, `isWellFormed`, at most 32 code points, NUL and a character outside the Basic Multilingual Plane.

## Unit 03.2: Run loop, failures and verification

**Why here:** unblocks 02.2 and every later plan.

- Rework `src/run.ts` (`runOnce`): order of EX-4, conditions in declared order then choice lists (EX-3), selection with equal chance, a new argument object for each step, `rejections()` once each run with the form check of LA-10, `instanceof` matching without `cause` or `AggregateError.errors`, a `Symbol.hasInstance` that throws (EX-6).
- `src/thrown.ts`: the EX-7 message forms, `(value cannot be shown)`, and the `AssertionError` test by the `name` property (ADR 0003 amendment).
- `C` counts its own verifications. The Vitest entry point passes `() => expect.getState().assertionCalls`, and the core reads it only around each check (EX-9).
- Rework `src/engine.ts`: limits read once from the test start object, factory checks of 02.1, the search loop.
- Minimum read of `LEXLEGIS_SEED` (a valid value or a new seed). Plan 05 owns it later.
- Minimum record: `src/record.ts` types and a final record write in `src/lawtest.ts` when `LEXLEGIS_REPORT_DIR` is set (law name, file path, state, seed, reason, message, runs, steps with action and `rejected`). Plan 06 owns it later. The helper of 01.3 reads records from here on.
- Rework both runner entry points to call `src/lawtest.ts`. Under Vitest, register the test with a timeout of 0. A failed law throws an `Error` with the failure text. Do not use `assert` or `expect` for it, so the count of Vitest does not change.

**Tests:** the table below for EX-1 to EX-9. Rework `test/unit-run.test.ts`. Add `test/unit-thrown.test.ts`. Move `test/behavior.test.ts` and `test/wallet.test.ts` off the removed exports.

**Observability and rollback:** each failure message names its source (EX-7). Revert.

**Acceptance:** tests of EX-1 to EX-9 pass, except the deferred assertions.

### Result (2026-12-10)

- `src/run.ts` (`runOnce`): the factory call of each run is checked (class, new object). The body calls `given`, `actions()` (checked, then compared with the first run), `rejections()` (checked again in each run) and `check`. At each step it calls every condition in declared order, then the computed lists of the actions whose condition is `true`, in input order. A wrong condition or list result stops the evaluation with a configuration error. Each call of a condition, a computed list and `call` has no `this`. A rejection must be an object and an `instanceof` an entry. A `Symbol.hasInstance` that throws fails the law with reason `error` at the action, and the step stays not rejected. A configuration error keeps its kind wherever law code throws it, and gets the source as its place.
- `src/thrown.ts`: the EX-7 message forms with `(value cannot be shown)`, the `AssertionError` test by `name`, the message of an `AssertionError` or `check failed`, and `causeLines` for the `cause` chain.
- `C` counts its own verifications and ignores calls after the check settled. The core reads the optional counter just before and just after each check. A thrown `AssertionError` in a check is reason `check`, any other value reason `error`, also after a failed `c.verify`.
- `src/engine.ts` (`runLaw(factory, { seed, first, counter })`): the test start call checks the factory result against the registration object, the member forms, both limits (read once) and `rejections()`. It no longer reads `process.env`. `formatReport` stays until 06.1, and shows a step input it cannot encode as `(value cannot be shown)`.
- Seed: `src/lawtest.ts` reads `LEXLEGIS_SEED`, or takes a new seed. A value that is not valid is a configuration error (`LEXLEGIS_SEED is "<value>", want ...`), so the law does not run. Plan 05 owns the full rules.
- Minimum record: `src/record.ts` holds the types. With `LEXLEGIS_REPORT_DIR` set, `runTest` writes one final record (law, file, state, seed, reason, message, runs, steps with action and `rejected`, cause) to a temporary file with mode 0600 and renames it to `<random>.json`. States are `passed`, `failed` and `did not run` (configuration error or hook failure). No `started` record, no inputs and no filter yet (06.1). A write error fails the test with `lexlegis: record error: law <name>: ...`.
- Failure text: a failed law throws an `Error` with the text of `formatReport`, with no `assert` or `expect`. Each error that `lawTest` gives the runner gets one `caused by:` line for each value of its `cause` chain (ADR 0004 amendment 2).
- Runner entry points call `src/lawtest.ts`. node:test passes `t.filePath`. Vitest passes `ctx.task.file.filepath` and `() => expect.getState().assertionCalls`, and registers the test with `{ timeout: 0 }`. It does not use `test.sequential`: ADR 0004 amendment 2 makes the command turn off concurrency, and the guide states the limit.
- `test/helpers/project.ts`: `runRunner` gives each child a new report directory and a new `OUT` directory, and returns the records. `lawFiles`, `recordOf` and `outLines` are new.
- Fixtures: `test/fixtures/ex/<case>/` for `generators`, `special-values`, `sequence`, `search`, `limits`, `rejections`, `errors`, `outside`, `verification` and `verification-vitest` (only the Vitest test runs it, because it imports `expect`).
- Integration tests: `test/ex.cases.ts`, called by `test/ex-<story>.node.test.ts` and `test/ex-<story>.vitest.test.ts` for EX-1 to EX-9. The behavior cases Check after rejection and Unexpected error are in `ex-rejections` and `ex-errors`. Unit tests: `test/unit-run.test.ts` is reworked, `test/unit-thrown.test.ts` is new.
- Found: on Node.js 24 and 26, the message of a failed `assert.equal(1, 2, 'text')` is `text` followed by a blank line and `1 !== 2`. The test matches the start of the message.
- Not built: the never settling promise of EX-8 (it needs the time limit of the command, 06.6), and the rows of "Deferred assertions" below. The EX-8 timer and `process.exit` cases assert only the records: under node:test no record, under Vitest reason `error`.

## Unit 03.3: Vacuity and guide

**Why last:** needs counts from a complete search.

- For each action: available, selected and accepted counts, and one rejection to quote. A count of verifications. Judge once after the last search run. Repeat and shrinking runs do not change the counts. Messages of EX-10 and EX-11, with the advice text.
- `doc/guide/execution.md` with the text of EX-6, EX-8, EX-9 and EX-12. Add it to the documentation index.

**Tests:** EX-10 to EX-12. If time is short, cut the EX-12 points that the PRD allows to cut, never the guide text of EX-6, EX-8 and EX-9.

**Observability and rollback:** the vacuous message names each action, its cause and what to do.

**Acceptance:** tests of EX-10 to EX-12 pass, except the deferred assertions.

### Result (2026-12-10)

- `src/engine.ts`: `vacuity(tally)` after the last search run with no failure. For each action the run counts how often it was available, selected and accepted, and keeps one rejection in the form of EX-7. The message starts with `no failure was found, but the search tested too little:`, then one line for each action that was never accepted, in declared order (`never available`, `never selected` or `always rejected (<rejection>)`, each with its advice), then a line when no check verified anything. A failure in a run wins, so repeat and shrinking runs never reach the judgement.
- Fixtures: `test/fixtures/ex/vacuous-actions/`, `ex/vacuous-checks/` and `ex/bounds/`.
- Integration tests: `test/ex-vacuous-actions.*.test.ts` (with the Rejected action case), `test/ex-vacuous-checks.*.test.ts` (No verification and Late verification cases) and `test/ex-bounds.*.test.ts` (the step 3 law with `maxActions()` 2 and 20).
- Guide: `doc/guide/execution.md` with the text of EX-6, EX-8, EX-9 and EX-12, and the Vitest concurrency limit of ADR 0004 amendment 2. It is in the documentation index. No EX-12 point was cut.

## Deferred assertions

In this plan, `*` in a file name stands for `node` and `vitest`.

| Assertion | Added in | Test file |
| --- | --- | --- |
| EX-4: hook order around the run | 04.1 (done) | `test/ex-search.*.test.ts` |
| EX-5: no hook for a factory that throws in a run | 04.1 (done) | `test/ex-limits.*.test.ts` |
| EX-10 and EX-11: no repeat and no shrinking of a vacuous failure | 05.3 (done) | `test/ex-vacuous-actions.*.test.ts`, `test/ex-vacuous-checks.*.test.ts` |
| EX-8: exit code 2 for a timer throw, a forced exit under node:test and a hang. The hang case itself (an action whose promise never settles). Since 06.1 the test asserts the `started` record of the forced exit under node:test | 06.2, 06.3, 06.6 (done) | `test/ex-outside.*.test.ts` |
| EX-9: `expect.soft` gives exit code 2 under Vitest | 06.3 (done) | `test/ex-verification.vitest.test.ts` |
| Exit code assertions of the five cases below | 06.2, 06.3 (done) | The files of the case table |
| JSON assertions of the five cases below | 06.4 (done) | The files of the case table |

## Story and test file table

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| EX-1 | `test/ex-generators.node.test.ts`, `test/ex-generators.vitest.test.ts` | 03.1, 03.2 | 03.2 |
| EX-2 | `test/ex-special-values.node.test.ts`, `test/ex-special-values.vitest.test.ts` | 03.1, 03.2 | 03.2 |
| EX-3 | `test/ex-sequence.node.test.ts`, `test/ex-sequence.vitest.test.ts` | 03.2 | 03.2 |
| EX-4 | `test/ex-search.node.test.ts`, `test/ex-search.vitest.test.ts` | 03.2 | 04.1 |
| EX-5 | `test/ex-limits.node.test.ts`, `test/ex-limits.vitest.test.ts` | 03.2 | 04.1 |
| EX-6 | `test/ex-rejections.node.test.ts`, `test/ex-rejections.vitest.test.ts` | 03.2 | 06.4 |
| EX-7 | `test/ex-errors.node.test.ts`, `test/ex-errors.vitest.test.ts` | 03.2 | 06.4 |
| EX-8 | `test/ex-outside.node.test.ts`, `test/ex-outside.vitest.test.ts` | 03.0, 03.2 | 06.6 |
| EX-9 | `test/ex-verification.node.test.ts`, `test/ex-verification.vitest.test.ts` | 03.2 | 06.3 |
| EX-10 | `test/ex-vacuous-actions.node.test.ts`, `test/ex-vacuous-actions.vitest.test.ts` | 03.3 | 06.4 |
| EX-11 | `test/ex-vacuous-checks.node.test.ts`, `test/ex-vacuous-checks.vitest.test.ts` | 03.3 | 06.4 |
| EX-12 | `test/ex-bounds.node.test.ts`, `test/ex-bounds.vitest.test.ts` | 03.3 | 03.3 |

## Conformance cases owned

| Case | Story | Test file |
| --- | --- | --- |
| Check after rejection | EX-6 | `test/ex-rejections.node.test.ts`, `test/ex-rejections.vitest.test.ts` |
| Unexpected error | EX-7 | `test/ex-errors.node.test.ts`, `test/ex-errors.vitest.test.ts` |
| Rejected action | EX-10 | `test/ex-vacuous-actions.node.test.ts`, `test/ex-vacuous-actions.vitest.test.ts` |
| No verification | EX-11 | `test/ex-vacuous-checks.node.test.ts`, `test/ex-vacuous-checks.vitest.test.ts` |
| Late verification | EX-11 | `test/ex-vacuous-checks.node.test.ts`, `test/ex-vacuous-checks.vitest.test.ts` |

## Security review

Generated input reaches only developer code. Strings hold control characters and NUL, so a law can send them to a real system. The guide says to use disposable state. Application code can throw any value, and a getter or `String(value)` can throw again. `src/thrown.ts` catches each such read, so the library never fails with its own `TypeError`. A thrown value outside the awaited promise, a forced exit or a hang is a documented limit with exit code 2 under the command. Messages can hold secrets. Plan 06 escapes them and warns about them.

## Compatibility and rollout

No users yet. A later change of draws or chances changes what a seed gives, and the release notes must say so. The record format is internal and grows in plan 06.

## Open items for the owner

1. Accept the PRD APV choices 1 to 7.
2. Is 500 runs of 20 actions fast enough with a real database? Not measured. Unit 07.0 records one number. The question stays open.

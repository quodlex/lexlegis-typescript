# Plan 05: Replay and shrink failures

**Status: Proposed.** Sequences the [replay and shrinking PRD](../specs/spec-replay-shrinking.md) (RS-1 to RS-9) with [ADR 0002](../adr/0002-own-generation-and-shrinking.md), [ADR 0003](../adr/0003-verification.md) and [ADR 0004](../adr/0004-command-runners-discovery.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). Needs 03.2, 04.1, 04.2 and 06.1. After this plan, build 04.3.

## Scope

**In scope:** seed choice and validation, replay, one repeat, the error type, the three shrinking passes with the details that the PRD fixes, the `runs` count, the limit of 1000 candidate runs, and `doc/guide/replay.md`.

**Out of scope:** replay from a file or JSON, saved failures, a seed option or a seed for each law, shrink settings, and a promise of the shortest sequence.

## Assumptions this plan makes (flagged, not decided)

1. Files: `src/seed.ts`, `src/shrink.ts`, and the error type walk in `src/thrown.ts`. Seed parsing, the walk and the shrinker do no input or output. The shrinker gets a run function, so unit tests use a hand-written fake.
2. The seed code replaces the minimum read of 03.2. No second reader remains.
3. Distances and sums are `bigint` (ADR 0002 amendment).
4. The PRD APV items 1 to 7 are built as written.

## Unit 05.0: Trial (can change the design)

**Why first:** PRD open items 12 and 13. The fixed sequences, the cross-runner promise and the RS-9 margin are not tried, and the limit test fixes `runs` at 1002 on that margin.

- The skeleton `Rng` and draws give the same first 1000 values for seeds 0, 1 and 9223372036854775807 on Node.js 22, 24 and 26.
- The skeleton wallet law with one seed gives the same steps under node:test and under Vitest.
- A throwaway script lists the block removal candidates of the RS-9 limit fixture for its chosen seed, with the block sizes of RS-5, and counts the distinct ones. The count must pass 1000 before the value pass starts.

**Tests:** throwaway code, run in Docker.

**Observability and rollback:** record the seed, the counts and the result in this plan. If the distinct count is 1000 or less, choose another seed or a longer fixture, and tell the owner, who changes RS-9.

**Acceptance:** each point is shown, or the gap is recorded.

### Result (2026-12-10)

Run in Docker with `NODE_CPUS=4`. The trial code was throwaway, lived in a directory under the repository, and is deleted. No result contradicts the PRD or an ADR.

1. Fixed sequences. A script hashed the first 1000 values of `Rng.next()` and the first 1000 draws of `Gen.int(-10, 200)`, `Gen.int` over the full safe range, `Gen.bool`, `Gen.string` and a fixed `Gen.choice` of 7 values, for the seeds 0, 1 and 9223372036854775807. Node.js 22.22, 24.22 and 26.15 gave the same hashes for every seed and kind.
2. Cross-runner. The skeleton wallet law with the bug, with the seeds 1, 2, 42 and 9223372036854775807, gave the same reason, message, steps and `runs` under node:test and under Vitest 5.1.2, on Node.js 24 and 26 (and the assertion passed on 22). For example seed 1: one step `withdraw(amount: 101)`, 269 runs.
3. RS-9 margin. A script ran the search run of the limit fixture and listed the block removal candidates with the block sizes of RS-5 (1500, 750, 375, 187, 93, 46, 23, 11, 5, 2, 1):

| Seed | Special values in 1500 steps | Candidates of sizes 1500 to 2 | Distinct among them | Margin over 1000 |
| --- | --- | --- | --- | --- |
| 1 | 324 | 1319 | 1317 | 317 |
| 2 | 326 | 1319 | 1316 | 316 |
| 3 | 307 | 1319 | 1317 | 317 |
| 42 | 296 | 1319 | 1316 | 316 |

The 1000th distinct candidate is candidate 1002 or 1003, all in the block pass. So the limit stops shrinking before the value pass, as RS-9 says. The PRD estimate of a margin of 319 is close: 2 or 3 candidates are equal to an earlier one. **Chosen seed: 1.** The limit of 1000 is unchanged.

## Unit 05.1: Seed and replay

**Why here:** every later test depends on a stable seed.

- Keep the `^[0-9]+$` rule and the `bigint` compare of the skeleton `parseSeed`. Rework the message to name `LEXLEGIS_SEED` and the accepted form. Read through the environment lookup argument, so that set and empty differs from unset. Take the source of new seeds as an argument (`crypto.getRandomValues` in `src/lawtest.ts`).
- Read order of RS-2: after the `--law` filter and the stop file check, before the second factory call. A bad value is `did not run` with no seed and no hook.
- The seed goes into the record as a decimal string, and into the failure text as `LEXLEGIS_SEED=<seed>`.

**Tests:** `rs-seed` and `rs-bad-seed` integration tests, `rs-replay` for search runs, and a fixed sequence test on the three versions. Rework the seed rows of `test/unit-prng-seed-gen-law.test.ts`.

**Observability and rollback:** a bad value names the variable and the accepted form. The seed is in every record.

**Acceptance:** RS-1 to RS-3 tests pass for search runs, except the command criteria.

### Result (2026-12-10)

- `src/seed.ts`: `parseSeed` keeps `^[0-9]+$` and the `bigint` compare. The message is `LEXLEGIS_SEED is "<value>", want ASCII digits only, a whole number from 0 to 9223372036854775807`. `readSeed(env, fresh)` reads the variable through the lookup argument, so a set and empty value is an error, and takes `fresh()` limited to 63 bits when it is unset. `newSeed` is removed. `src/lawtest.ts` passes `crypto.getRandomValues` as the source, at the place of RS-2 (after the stop file, before the second factory call). The minimum read of 03.2 is gone.
- Fixtures: `test/fixtures/rs/seed/` (pass, check, error and vacuous laws that note `given` and both hooks) and `test/fixtures/rs/replay/` (the fixed sequence law `fixed`, two twins in one file, `other` in a second file, a law whose calls await timers of different lengths, and a vacuous law).
- Tests: `test/rs.cases.ts`, called by `test/rs-seed.*.test.ts` (RS-1: seeds without the variable differ, the seed of each record and the `LEXLEGIS_SEED=<seed>` line, a record seed accepted unchanged, 2^63 - 1), `test/rs-bad-seed.*.test.ts` (RS-2: `0`, 2^63 - 1 and `007`; empty, `-1`, `٥` and 2^63 give `did not run` with no seed and no `given` or hook in any law) and `test/rs-replay.*.test.ts` (RS-3: the fixed sequence of seed 1, two replays, twins, a vacuous replay, reversed file order and a name filter). `test/rs-replay.node.test.ts` also runs the cross-runner case. `test/unit-prng-seed-gen-law.test.ts` has every RS-2 value and `readSeed`. `test/rp.cases.ts` has the new message.
- The fixed sequence runs in `npm test` on Node.js 22, 24 and 26.
- Remains: the command criteria of RS-2 (06.2 to 06.4) and RS-3 with `--law` (06.5).

## Unit 05.2: Repeat, step record and error type

**Why second:** shrinking starts from a matching repeat.

- Record each input, a choice as its position. Keep the idea of the skeleton `replayChooser`. Rework it so that a repeat evaluates conditions and choice lists exactly as a search step does (RS-7).
- Replace `errTypes` with the walk of the PRD: constructor names, `cause` only `in` an `Error`, `typeof` for other values, 100 values, `<unreadable>` when a read throws.
- One repeat through the one run function. Same failure: same reason and, for `error`, the same error type. The "did not repeat" text of RS-4.
- The deferred "no repeat" assertions of plans 02 and 03.

**Tests:** `rs-repeat` integration tests. `test/unit-thrown.test.ts` gains the error type table.

**Observability and rollback:** the message says when the failure did not repeat.

**Acceptance:** RS-4 tests pass.

### Result (2026-12-10)

- `src/engine.ts`: after a search run with reason `check` or `error`, one repeat of the recorded steps through `runOnce` and `replayChooser`, also with zero steps. A repeat with another failure ends the law with the search reason and steps, and the message `<search message>; the failure did not repeat, so these are the original steps`. The `note` field of the report is removed, and `src/report.ts` no longer prints it.
- `replayChooser` already evaluated conditions and lists as a search step does, because the run loop evaluates once after the setup and after each step that ran, and a skipped step causes no new evaluation. It is kept.
- `src/thrown.ts`: `errorType(value)` is the walk of the PRD. A failure stores it as JSON text, so two types compare as strings. `errTypes` of `src/run.ts` is removed.
- A hook failure or a configuration error in the repeat keeps the search failure (`found`). `ConfigurationError` gained the non-enumerable `found` field. `src/lawtest.ts` treats both the same: the record is `did not run` and keeps the failure, and the text shows the error first, then the failure.
- Fixture `test/fixtures/rs/repeat/` (fails only once through a module variable, another error type in the repeat, zero steps, a message that names its run). Tests `test/rs-repeat.*.test.ts`. `test/unit-thrown.test.ts` has the error type table (null, undefined, a `cause` that is not followed outside an `Error`, `AggregateError`, a getter that throws, a `Proxy`, a cycle, 99 and 100 values, another realm).
- The deferred "no repeat" assertions: `test/la.cases.ts` (LA-12: no `runs` after a configuration error, three factory calls) and `test/ex.cases.ts` (EX-10 and EX-11: `runs` of each vacuous law is the number of search runs).

## Unit 05.3: Shrinking passes (high risk)

**Why here:** needs the repeat. The skeleton passes differ from the PRD (block sizes by one, a value pass with three fixed tries, `number` distances), so they are replaced.

- Block removal with the halving sizes and index rules of RS-5. The value pass with bisection, strings by code point blocks, and choices as positions (RS-6). The pair pass with its order, skip rule and halving `d` (RS-6). Restart rules after a shorter accepted candidate.
- Candidate acceptance: same failure and smaller (fewer steps, or a smaller `bigint` sum). Reason, message and steps come from the last accepted run (RS-5).
- Stop after a hook failure or a configuration error in a candidate, and keep the best failure so far (RS-7).
- The deferred "no shrinking" assertions of plans 02 and 03.

**Tests:** `rs-shrink-steps`, `rs-shrink-values` and `rs-candidates` integration tests. Rework `test/unit-shrink.test.ts` with the fake run function: block sizes, candidate order, the 700 example, pairs, restarts.

**Observability and rollback:** each reported failure comes from one observed run.

**Acceptance:** RS-5 to RS-7 tests pass, and two replays of a law that shrinks are equal.

### Result (2026-12-10)

- `src/shrink.ts` is replaced. `shrink(run, input, repeat)` gets a run function and does no input or output. It runs rounds of the three passes until a round accepts nothing: block removal with sizes `n`, `n/2` ... 1 and the index rules of RS-5; the value pass in step and input order (target first, then bisection on `bigint` distances; `false`; the empty string, then code point blocks of `n/2` ... 1; choices as positions); the pair pass over all `Gen.int` inputs in pair order, skipping a pair on opposite sides or at a target, halving `d`, and starting again at (1,2) after fewer steps. The value pass starts again at the same step and input index after fewer steps. `distance` and `measure` are `bigint`.
- Acceptance: the same failure, and fewer steps that ran, or the same number and a smaller sum. Reason, message and steps come from the last accepted run. A candidate that throws (a hook failure or a configuration error) stops shrinking, and `shrink` returns the best so far with that error. `src/engine.ts` puts the best failure on the error as `found`.
- Fixtures: `test/fixtures/rs/shrink-steps/` (break among noise, open then break, three laws where a candidate gives another type, another `cause` class or a thrown string, the message of the last accepted run, `node:assert` against `c.verify`), `rs/shrink-steps-vitest/` (`expect` against `c.verify`), `rs/shrink-values/` and `rs/candidates/`.
- Tests: `test/rs-shrink-steps.*.test.ts` (RS-5, seed 2, because with seed 1 the first failure of the type laws has no `x` step), `test/rs-shrink-values.node.test.ts` (RS-6: 10, -10, -5 with seed 1 and 5 with seed 5, `false`, `""` and the first choice, exactly `😀`, `pair(5, 0)`, the full safe range with no `-0`), `test/rs-candidates.node.test.ts` (RS-7: IDs from `crypto.randomUUID()` used only in their own run, a false condition, `arm` and `probe` with `runs` 3, a throwing condition or choice function with `runs` 2, a configuration error in the second candidate that keeps the best failure). `test/unit-shrink.test.ts` is reworked with a fake run function: `same`, `bigint` distances, block sizes and order, the same index after an acceptance, the 700 example, both sides, strings and choices, value order, the restart after fewer steps, pairs and their order and skip rule, identical candidates, the limit, a candidate that throws, the full safe range and zero steps.
- Two replays of a law that shrinks are equal: `test/rs-replay.*.test.ts` and `test/hk-shrink.node.test.ts`.
- Found: removing a block can give a candidate equal to an earlier one (for example the last block of one size and of the next size). These do not run (RS-8).
- Not shown by an integration test: a candidate that fails before its last step. The unit restart test shows that only the steps that ran count.

## Unit 05.4: Count, limit and guide

**Why last:** the guide states the final rules.

- `runs` counts search runs, the repeat and each candidate that started (RS-8). An identical candidate does not run again and is not counted.
- At most 1000 candidate runs after the repeat. The limit fixture of RS-9 with the seed of 05.0.
- `doc/guide/replay.md` with every point of the PRD list. Add it to the documentation index.

**Tests:** `rs-runs` and `rs-limit` integration tests. The guide check is in `test/rs-replay.node.test.ts`.

**Observability and rollback:** `runs` shows the work done. Revert.

**Acceptance:** RS-8 and RS-9 tests and the guide check pass.

### Result (2026-12-10)

- `runs` counts every `runOnce` call: the search runs, the repeat and each candidate that started. `src/shrink.ts` keeps a set of the candidates that ran (the repeat input included), so an identical candidate does not run and is not counted, and it stops at `LIMIT` (1000) candidate runs.
- Fixtures: `test/fixtures/rs/runs/` and `test/fixtures/rs/limit/` (the RS-9 fixture; the first run notes its 1500 values).
- Tests: `test/rs-runs.*.test.ts` (RS-8: 4 runs for a failure in search run 1 with one identical candidate skipped, 6 for a failure in search run 3, 7 and 500 for passing laws, 9 factory calls for 7 runs, hook counts equal to `runs`) and `test/rs-limit.node.test.ts` (RS-9 with seed 1: `runs` 1002, the 1500 original values).
- Guide: `doc/guide/replay.md` with every point of the PRD list, in the documentation index. The check is `rsGuide` in `test/rs-replay.node.test.ts`.
- `stryker.config.json` is unchanged: no new module in `src/`. Mutation was not run.
- Commands: see the definition of done after unit 04.3 in [plan 04](plan-04-reset.md).

## Deferred assertions

| Assertion | Added in | Test file |
| --- | --- | --- |
| RS-2: Invalid seed gives exit code 2 under each runner | 06.2, 06.3 (done) | `test/rs-bad-seed.node.test.ts`, `test/rs-bad-seed.vitest.test.ts` |
| RS-2: Invalid seed writes no JSON file | 06.4 (done) | the same files |
| RS-3: the same sequences with `--law` | 06.5 (done) | `test/rs-replay.node.test.ts`, `test/rs-replay.vitest.test.ts` |

## Story and test file table

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| RS-1 | `test/rs-seed.node.test.ts`, `test/rs-seed.vitest.test.ts` | 05.1 | 05.1 |
| RS-2 | `test/rs-bad-seed.node.test.ts`, `test/rs-bad-seed.vitest.test.ts` | 05.1 | 06.4 |
| RS-3 | `test/rs-replay.node.test.ts`, `test/rs-replay.vitest.test.ts` | 05.0, 05.1, 05.4 | 06.5 |
| RS-4 | `test/rs-repeat.node.test.ts`, `test/rs-repeat.vitest.test.ts` | 05.2 | 05.2 |
| RS-5 | `test/rs-shrink-steps.node.test.ts`, `test/rs-shrink-steps.vitest.test.ts` | 05.3 | 05.3 |
| RS-6 | `test/rs-shrink-values.node.test.ts` | 05.3 | 05.3 |
| RS-7 | `test/rs-candidates.node.test.ts` | 05.2, 05.3 | 05.3 |
| RS-8 | `test/rs-runs.node.test.ts`, `test/rs-runs.vitest.test.ts` | 05.4 | 05.4 |
| RS-9 | `test/rs-limit.node.test.ts` | 05.0, 05.4 | 05.4 |

## Conformance cases owned

| Case | Story | Test file |
| --- | --- | --- |
| Invalid seed | RS-2 | `test/rs-bad-seed.node.test.ts`, `test/rs-bad-seed.vitest.test.ts` |

## Security review

`LEXLEGIS_SEED` is the only outside input of this plan, and it is validated before the factory runs. The seed is not a secret, and the random source is not for cryptography. Shrinking calls a faulty application up to 1001 more times, so effects that a reset cannot undo happen again. The guide says so. The error type walk catches every read that throws and stops at 100 values, so a `Proxy` or a `cause` cycle cannot hang it.

## Compatibility and rollout

No users yet. After release, a change of draws, passes or chances changes what a seed gives, and the release notes must say so. The time limit of the command covers shrinking.

## Open items for the owner

1. Accept the PRD APV items 1 to 7.
2. The chance of 1 in 5 for special values and the limit of 1000 are not measured.
3. If 05.0 shows a margin of 1000 or less for RS-9, the PRD fixture changes.

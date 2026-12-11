# Replay and shrinking PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Nothing is built yet against this PRD. The skeleton in `src/` (`seed.ts`, `prng.ts`, `shrink.ts`, `engine.ts`) is a starting point, not a build of these stories. "APV" means "assumption pending validation". The decisions come from the [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#replay-and-shrinking), [ADR 0001](../adr/0001-public-api.md), [ADR 0002](../adr/0002-own-generation-and-shrinking.md), [ADR 0003](../adr/0003-verification.md), [ADR 0004](../adr/0004-command-runners-discovery.md) and [ADR 0005](../adr/0005-time-limit.md). All five ADRs are accepted, with the amendments of 2026-12-10. The [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10) makes this PRD the record of the shrinking details that fix what a seed gives.

Prefix: `RS`

## Problem and goal

lexlegis selects actions and input at random. A TypeScript or JavaScript developer who sees a law fail cannot debug it or prove a fix without the same sequence again. The first failing sequence can also hold many steps that do not matter.

Goal: every failure comes with a seed that repeats it, under node:test and under Vitest, and with a shortened sequence that the library saw fail. Automated coding agents are secondary users (APV). They need a fixed way to supply a seed and a result that they can compare.

Success criteria:

- A second execution with the reported seed gives the same steps, as the [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md) requires, under each runner.
- The same seed gives the same steps under node:test and under Vitest, and on Node.js 22, 24 and 26.
- The fixtures in RS-5 and RS-6 give the exact steps and values that those stories state.
- The library never reports a sequence that it did not see fail.

## Scope

| Topic | In or out | Document | Priority |
|---|---|---|---|
| Seed choice, `LEXLEGIS_SEED`, replay (RS-1 to RS-3) | In | This file | Must |
| Repeat of a failure (RS-4) | In | This file | Must |
| Shrinking of steps and values, valid candidates (RS-5 to RS-7) | In | This file | Must |
| `runs` count of the repeat and shrinking, the run limit (RS-8, RS-9) | In | This file | Must |
| Conformance case "Invalid seed" (RS-2) | In | This file | Must |
| Law API, names, conditions, computed choices, declaration identity | Out | [`spec-law-authoring.md`](spec-law-authoring.md) | |
| Draws, run loop, limits, rejections, verifications, failure reasons, vacuity | Out | [`spec-execution.md`](spec-execution.md) | |
| Reset hooks and hook failures, also during shrinking | Out | [`spec-reset.md`](spec-reset.md) | |
| Text report, JSON format of the seed, records, exit codes, command, wallet case | Out | [`spec-reporting.md`](spec-reporting.md) | |
| Database reset | Out | [`spec-database-adapter.md`](spec-database-adapter.md) | |
| Approval of changes to `laws/` | Out | [`spec-law-protection.md`](spec-law-protection.md) | |

All requirements are "must" because the specification requires them or [ADR 0002](../adr/0002-own-generation-and-shrinking.md) relies on them. This document also leaves out:

- Replay of a step list from a file or from JSON.
- A saved store of past failures.
- A command option for the seed. The environment variable is the only input.
- A seed for each law.
- A setting that turns off or tunes shrinking.
- A guarantee of the shortest sequence.
- Replay between library versions or between libraries.

## Terms and public API

The [specification terms](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#terms) apply. This document adds:

| Term | Meaning |
|---|---|
| Execution | One test of one law: the search runs and, after a failure, the repeat and shrinking |
| Replay | A new execution with a seed that the developer supplies |
| Original steps | The steps of the first search run that failed |
| Repeat | One run of the original steps, before shrinking |
| Candidate | A changed list of recorded steps that shrinking runs |
| Same failure | The same reason (`check` or `error`) and, for `error`, the same error type. Messages can differ |
| Error type | The list of constructor names of the thrown value and of its `cause` chain ([ADR 0002](../adr/0002-own-generation-and-shrinking.md)) |
| Shrink target | The value that shrinking moves an input towards: for `Gen.int`, zero or the bound nearest to zero; `false`; the empty string; position 0 of a choice list |
| Distance | How far an input is from its shrink target: for `Gen.int`, the absolute difference; for `Gen.bool`, 1 for `true` and 0 for `false`; for `Gen.string`, the number of code points; for `Gen.choice`, the position ([ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10)) |

Details of the error type. The `<unreadable>` entry is decided in the [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10). The other details are APV:

- The walk starts at the thrown value. If the value is `instanceof Error`, the entry is `value.constructor.name`, and the walk moves on to `value.cause` if `'cause' in value`. If the value is not an `Error`, the entry is `typeof value`, and the walk ends. A thrown `null` is `object`.
- The walk visits at most 100 values, so a `cause` cycle ends.
- The walk can call application code (a getter or a `Proxy`). If reading `constructor`, `name` or `cause` throws, the walk stops and adds the fixed entry `<unreadable>`. The error does not escape the walk.
- The walk does not follow `AggregateError.errors`.
- An `Error` from another realm (for example `node:vm`) is not `instanceof Error`, so its entry is `object`. Two classes with the same name are the same type.

This feature adds no export to the public API. The only public name is the environment variable `LEXLEGIS_SEED`:

```sh
LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative
```

The same variable works with a runner alone:

```sh
LEXLEGIS_SEED=48213 node --test laws/wallet.test.ts
LEXLEGIS_SEED=48213 npx vitest run laws/wallet.test.ts
```

The seed is a `bigint` in the core. It never becomes a `number`, because a seed above 2^53 would lose digits.

## Requirements

Criteria marked "(each runner)" depend on the runner. Each needs an integration test under node:test and one under Vitest ([testing rules](../rules/testing.md)).

### RS-1 Get a seed for every execution

As a developer, I want each law execution to have a seed, so that I can repeat any result that I see.

- Given `LEXLEGIS_SEED` is not set, when a law runs, then the library takes a new seed for that law from `crypto.getRandomValues`, limited to 63 bits.
- Given a fixture that records the seeds of several separate executions without the variable, when they finish, then the seeds are not all equal.
- Given a law passes, or fails with any reason, when it ends, then its record holds the seed (each runner).
- Given a law fails, when the runner prints the test failure, then the output holds the seed and the line `LEXLEGIS_SEED=<seed>` (each runner).
- Given a seed from a record or from the output, when the developer sets it as `LEXLEGIS_SEED`, then the library accepts it unchanged.
- Given the seed `9223372036854775807`, when the law fails, then the record and the output show exactly those digits.

With the command, `lawTest` adds the seed to the record before it calls the factory ([ADR 0004](../adr/0004-command-runners-discovery.md#records)), so a process that dies still leaves the seed. [RP-5](spec-reporting.md#rp-5-read-the-text-report) defines the text form of the seed, and [RP-7](spec-reporting.md#rp-7-get-the-result-as-json) the JSON form: a JSON number with its exact decimal digits.

### RS-2 Reject a bad seed

As a developer, I want a clear error for a bad seed, so that I do not believe that I replayed a failure when I did not.

A valid value holds ASCII digits only and is from 0 to 9223372036854775807. Leading zeros are valid (APV). The library reads the variable with a lookup function that it gets as an argument, so a variable that is set and empty differs from one that is not set.

`lawTest` reads it when the test runs, after the `--law` filter and the stop file check, and before the second call of the factory ([ADR 0004](../adr/0004-command-runners-discovery.md#records)). A law that `--law` does not select does not check it. A bad value therefore wins over each error that needs the factory. The record is `did not run`, with the message as its cause and no seed.

- Given `LEXLEGIS_SEED` is `0`, `9223372036854775807` or `007`, when a law runs, then the library uses the seed 0, 9223372036854775807 or 7.
- Given the value is empty, `-1`, `+5`, `-0`, `1.5`, `1e3`, `0x10`, `1_000`, ` 5`, `5 `, a non-ASCII digit such as `٥`, or `9223372036854775808`, when a law starts, then it is a configuration error. The message names `LEXLEGIS_SEED` and the accepted form.
- Given a bad value, when several laws run, then each law has this error. No law runs `given` or a hook, and no law is shown as passed (each runner).
- Given the [behavior case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md) "Invalid seed" (`-1`), when the command runs, then it exits with 2 and writes no JSON file (each runner).

Under plain `node --test` or `vitest run`, the error is a failed test. The command alone gives exit code 2.

### RS-3 Replay a failure

As a developer, I want to supply a seed, so that I see the same failure while I debug it.

Replay is a complete execution: the same search runs in the same order, then the same repeat and shrinking. The result stays the same only while these stay the same: the seed, the law and application code, the lexlegis version, `runs()`, `maxActions()` and the starting state of each run. The runner and the Node.js version are not part of this list.

- Given a failed law and its seed, when the developer replays it twice, then both results have the same reason, message, steps and `runs` (each runner).
- Given a law that uses only `c.verify`, and one seed, when it runs under node:test and under Vitest, then both results have the same reason, steps and `runs`.
- Given the seed of a law that failed as `vacuous`, when it is replayed, then it fails as `vacuous` again.
- Given `LEXLEGIS_SEED` is set, when several laws run, then each uses that value in its own random stream.
- Given the same seed, when `--law`, `--test-name-pattern`, Vitest `-t`, another file order or another law order is used, then each law has the same sequences as before (each runner). Laws that share stored state are excluded from this promise.
- Given an action that awaits a timer of a different length in each call, when the law is replayed, then the steps are the same. The library awaits each call before it draws again, so timing does not change the draws.
- Given a fixed seed and a fixture law, when it runs, then it gives the fixed sequence that the test holds, on Node.js 22, 24 and 26. A change of this sequence needs a release note.
- Given the developer fixed the fault, when they replay the seed, then the library tests the corrected code. The sequences can differ from before.

### RS-4 Repeat the failure first

As a developer, I want to know when a failure does not repeat, so that I look for hidden state or randomness.

- Given a run fails with `check` or `error`, when the search stops, then the library runs the original steps once. It does this also when there are zero steps.
- Given the repeat gives the same failure, when there are steps, then shrinking starts.
- Given the repeat gives the same failure and no candidate is accepted, when the execution ends, then the reason, the message and the steps all come from the repeat run, not from the search run.
- Given the repeat passes or gives another failure, when the execution ends, then the law still fails and the library does not shrink. The reason and the steps come from the search run. The message is the message of the search run, then `; `, then the text `the failure did not repeat, so these are the original steps`.
- Given a fixture law that fails only the first time, through a module variable, when it runs, then it is never shown as passed (each runner).
- Given a `vacuous` failure or a configuration error, when the execution ends, then there is no repeat and no shrinking.

A repeat follows the candidate rules in RS-7, also the rule on conditions and choice lists. So a failure that the search raised while it selected a step, in a condition or a choice function, repeats in the same place. If the repeat skips a step and still gives the same failure, the library reports only the steps that ran (APV). A failure that happens only sometimes can pass one repeat. The library then reports a sequence that it did see fail.

### RS-5 Remove steps that do not matter

As a developer, I want a short failing sequence, so that I read only what leads to the failure.

- Given a run fails and the repeat matches, when shrinking ends, then the reported sequence is not longer than the original and the library saw it give the same failure.
- Given a law that fails after any one call of `break`, among harmless actions, when it runs, then the reported sequence is exactly one `break`.
- Given a law that fails only after `open` and then `break`, when it runs, then the reported sequence is exactly those two steps.
- Given a candidate fails with another reason, or another error type (a `TypeError` in place of a `RangeError`, the same class with another `cause` class, or a thrown string in place of an `Error`), when shrinking compares it, then it rejects the candidate.
- Given a candidate fails with the same error type and another message, when shrinking compares it, then it can accept the candidate.
- Given a check that fails through `expect` in one run and through `c.verify(false, …)` in another, when shrinking compares them, then both are reason `check` and match (Vitest). The same holds for a failed `node:assert` call and `c.verify` (each runner).
- Given the law fails with zero steps, when it runs, then the reported steps are empty and no candidate runs.
- Given shrinking accepted one or more candidates, when the execution ends, then the reason, the message and the steps all come from the last accepted candidate run. For example, a law that fails when `add(n)` has `n >= 10` and puts `n` in its message reports the message with 10 next to the step `add(10)`.

The passes and their order are in [ADR 0002](../adr/0002-own-generation-and-shrinking.md#shrinking): remove blocks of steps, make each value smaller, lower two integers by the same amount. They use no random numbers. The result does not have to be the shortest possible one.

A candidate is accepted only if it is the same failure and it is smaller: fewer steps, or the same number of steps and a smaller sum of distances. The sum uses `bigint`, because many large integers can pass 2^53 ([ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10)).

Block removal (the first pass). These details fix what a seed gives. This PRD holds them, and a change needs a release note ([ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10)):

- Let `n` be the number of steps when the pass starts. The block sizes are `n`, then `n/2`, then each next half (integer division), down to 1.
- For one size `k`, the pass starts at index 0 and removes the block of `k` steps that starts there. The last block can be shorter.
- If the candidate is accepted, the pass tries the same index again in the shorter list. If not, the index moves forward by `k`.
- The pass ends all block sizes before the value pass starts.
- A later round computes `n` again from the current steps.

### RS-6 Make input values smaller

As a developer, I want small input values that still fail, so that I see the boundary that my code gets wrong.

| Generator | Smaller |
|---|---|
| `Gen.int` | Nearer to the shrink target and on the same side of it |
| `Gen.bool` | `false` |
| `Gen.string` | Fewer code points. The remaining code points do not change |
| `Gen.choice` | An earlier position in the list |

- Given a law that fails when `add(n)` has `n >= 10`, with `Gen.int(0, 1000)`, when it runs, then the reported input is 10.
- Given a law that fails when `add(n)` has `n <= -10`, with `Gen.int(-1000, -5)`, when it runs, then the reported input is -10.
- Given a law that fails when `add(n)` has `n >= 5` or `n <= -5`, with `Gen.int(-100, 100)`, when the original value is negative, then the reported input is -5. When it is positive, the reported input is 5.
- Given an action with a boolean, a string and a fixed choice that fails for every input, when it runs, then the report shows `false`, the empty string and the first choice.
- Given a law that fails when a string input holds `😀`, when it runs, then the reported string is exactly `😀`, and no reported string holds half of a surrogate pair.
- Given a law that fails when `pair(a, b)` has `a - b === 5`, with `Gen.int(0, 100)` for both, when it runs, then the reported input is 5 and 0. One value alone cannot move, so the library must lower both together.
- Given `Gen.int(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)`, when shrinking runs, then every tried value is a safe integer in the range, and no distance loses precision.
- Given any integer input, when the library reports it, then it is never `-0`.

APV: a change from -5 to 5, or from 5 to -5, does not make the sum smaller, so it is never accepted. The value pass never tries it.

The value pass (the second pass). This PRD holds these details ([ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10)):

- The pass visits one value at a time: the steps from first to last, and in each step the inputs in declared order.
- Each candidate differs from the current steps in this one value only.
- `Gen.int`: if the value is the target, the pass does nothing. If not, it tries the target first. If that is rejected, it bisects the distance from the target, on the side of the current value. `lo` is the distance 0 (rejected) and `hi` is the current distance. While `hi - lo > 1`, it tries the distance `mid = lo + (hi - lo) / 2` (integer division). If accepted, `hi = mid`. If not, `lo = mid`. The distances use `bigint`, because the distance between two safe integers can pass 2^53.
- `Gen.bool`: if the value is `true`, it tries `false`.
- `Gen.string`: if the string is not empty, it tries the empty string first. If that is rejected, it removes blocks of code points. With `n` code points at the start, the block sizes are `n/2`, then each next half, down to 1. Each size follows the index rules of block removal.
- `Gen.choice`: the value is the recorded position. It follows the `Gen.int` rule with the target position 0.
- If an accepted candidate has fewer steps than before (a step was skipped or did not run), the pass stops its work on this value. It starts again at the same step index and input index of the new list, if they exist. If they do not, it moves to the next value that exists.
- Bisection finds a boundary that the library saw fail. If the failing values are not one unbroken range, it may not be the smallest failing value.

For example, a law that fails when `n >= 10`, with `Gen.int(0, 1000)` and a current value of 700, tries 0, 350, 175, 87, 43, 21, 10, 5, 7, 8 and 9, and keeps 10.

"Lower two integers" (the third pass). This PRD holds these details ([ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10)):

- The pass lists every `Gen.int` input of all steps, in step order and then in declared input order. Choice positions are not part of this list.
- Every two entries of the list are a pair, from the same step or from different steps. The pass tries pairs in the order (1,2), (1,3) and so on, then (2,3).
- Both values move by the same amount `d`, each towards its own target. If the two values are on opposite sides of their targets, or either is at its target, the pass skips the pair ([ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10)).
- The first `d` is the smaller of the two distances. If the candidate is rejected, `d` is halved (integer division). The pair ends when `d` is 0. If it is accepted, the pass computes `d` again for the same pair from the new values.
- If an accepted candidate has fewer steps than before, the pass builds the list again from the new steps and starts again at the pair (1,2).

### RS-7 Run each candidate as a valid run

As a developer, I want every shortened sequence to be one that my law allows, so that I do not chase an impossible failure.

A recorded choice is a position in the list. Each candidate computes conditions and choice lists again, so IDs that differ between runs still work.

A repeat and each candidate evaluate conditions and choice lists exactly as a search step does: every condition, in declared order, then the choice lists of each action whose condition is true. This covers all actions, not only the recorded one. It happens once after the setup and once after each step that ran. So it also happens after the last recorded step, and when there are zero steps. As in the search, there is no evaluation after `maxActions()` steps. A skipped step does not change the state, so it causes no new evaluation. An error here ends the run with reason `error`, and the result holds the steps that ran.

- Given a candidate without the step that created a value, when a later step finds no entry at its position, then the library skips that step and does not report it.
- Given a candidate step whose condition is false, when the candidate runs, then the library does not call the action and does not report it.
- Given an application that makes IDs with `crypto.randomUUID()`, when the library shrinks or replays, then each call receives an ID from that run, and the positions and results match.
- Given any repeat or candidate, when it runs, then it uses the same run function as a search run: a new law from the factory, both hooks, `given`, and checks after the setup and after each step, each awaited.
- Given a candidate fails before its last step, when it ends, then the candidate result holds only the steps that ran.
- Given a hook failure or a configuration error during the repeat or shrinking, when it happens, then no further candidate runs, and the text output keeps the best failure so far and its seed. For a hook failure, the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#hook-failures) decides this, and [HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails) owns it. For a configuration error it is APV. [Records](spec-reporting.md#records) and [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) define the record and the exit code.
- Given a law with the actions `arm` and `probe`, where the condition of `probe` is false until `arm` ran and then throws, when it runs, then it fails with reason `error`, the message names the condition of `probe`, the steps are one `arm`, the failure repeats, and `runs` is 3 (search, repeat and the empty candidate, which passes).
- Given a law whose condition throws after the setup, when it runs, then it fails with reason `error`, the steps are empty, the failure repeats and `runs` is 2. The same applies to a computed choice function that throws.

### RS-8 Count every run

As a developer, I want `runs` to count the repeat and shrinking, so that I see how much work the library did and can compare two replays.

- Given a law fails in search run `s`, when the execution ends, then `runs` is `s`, plus 1 for the repeat, plus the number of candidates that started.
- Given a law passes, when it ends, then `runs` is the number of search runs, `runs()` (500 by default).
- Given the factory calls that only read the name or the declarations ([ADR 0001](../adr/0001-public-api.md#rules)), when `runs` is counted, then they are not runs.
- Given a candidate that is identical to one that already ran in this execution, when a pass makes it again, then the library does not run it again, treats it as rejected and does not count it (APV).
- Given a law that fails and shrinks, and whose hooks count their calls as in the "Hooks" [behavior case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it ends, then each hook count is not less than `runs` (each runner). [HK-1](spec-reset.md#hk-1-reset-stored-state-around-every-search-run) owns the case itself.

### RS-9 Limit the work of shrinking

As a developer, I want a limit on shrinking runs, so that shrinking ends even with a slow application.

- Given any failure, when the law is shrunk, then the library starts at most 1000 candidate runs after the repeat.
- Given a long sequence that reaches the limit, when shrinking stops, then the library reports the smallest sequence that it saw give the same failure, with the reason and message of the run that gave it.
- Given a full round of all passes changes nothing, when the round ends, then shrinking stops.
- Given the limit fixture below, when it runs, then `runs` is 1002 and the steps are all 1500 original steps with their original values.

The limit is fixed, with no setting. It counts runs and not time, so replay gives the same result.

The limit fixture has one action `tick(n)` with `Gen.int(0, Number.MAX_SAFE_INTEGER)`. `given` sets a call count to zero. The check fails when the count is 1500. `runs()` is 1 and `maxActions()` is 1500. Every shorter list passes, so no candidate is accepted. With the block sizes of RS-5, the sizes 1500 down to 5 give 569 candidates and size 2 gives 750 more, 1319 in total. This is arithmetic, not a run, and it assumes that no two candidates are equal. A margin of 319 covers the few equal ones that the special values can cause. So the limit stops the block pass before the value pass can change a value. `runs` is 1 search run, 1 repeat and 1000 candidates. An action with no input does not work here, because all removals of one size give the same candidate.

## Non-functional requirements

- Performance: no time target. Nothing is measured. Each repeat and candidate runs setup and hooks, and RS-9 bounds only the count. node:test has no default test timeout. Under Vitest, `lawTest` sets a timeout of 0 ([ADR 0004](../adr/0004-command-runners-discovery.md#command)), so the Vitest default of 5 seconds does not stop shrinking. Under the command, the time limit of [ADR 0005](../adr/0005-time-limit.md) covers the search and shrinking together, 600 seconds by default ([RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)). `bigint` arithmetic is slower than `number` arithmetic, and the draws are a small part of a run.
- Reliability: the same inputs give the same result under both runners and on each supported Node.js version (RS-3). splitmix64 on `bigint` is plain arithmetic, so no engine change can alter the stream. Reported steps are observed steps (RS-4, RS-5).
- Security: `LEXLEGIS_SEED` is the only outside input of this feature, and RS-2 validates it. The seed is not a secret, and the random source is not for cryptography. Shrinking calls the application many times after a fault, so effects that a reset cannot undo happen again.
- Privacy: this feature stores nothing. [`spec-reporting.md`](spec-reporting.md) covers printed input values.
- Boundaries ([architecture rules](../rules/architecture.md)): no runtime dependency. The environment lookup and the source of new seeds are arguments of the engine, not reads of `process.env` or calls of `crypto` inside the core. Seed parsing, the random source and the shrinker have no input or output, so unit tests can run them alone with a fake run function. No module variable holds a random stream.
- Observability: the seed, the message of RS-4 and the report.
- Rollout: a new package with no users to migrate. A later change of draws, passes or chances changes what a seed gives, and the release notes must say so.

## UX

The interface is one environment variable and plain text from node:test, Vitest or `npx --no -- lexlegis`. There is no graphical interface, so responsive layout and visual accessibility do not apply.

Flow: a law fails. The developer reads the short sequence, sets the seed to debug it, fixes the code, runs with the seed, then removes the variable. The first run of a law needs no setup. Error states are a bad seed (RS-2) and a failure that does not repeat (RS-4). Shrinking shows no progress (APV: this is acceptable for version 0.1).

## Documentation deliverables

`doc/guide/replay.md` must state:

- How to replay with `LEXLEGIS_SEED`, with the command and with each runner alone.
- That the same seed gives the same steps under node:test and under Vitest.
- A choice function must return a stable order. A database query needs an explicit `ORDER BY`.
- `Math.random()`, `Date.now()`, `new Date()`, `performance.now()` and `crypto.randomUUID()` in application code can break replay, unless the result only feeds a choice list by position.
- A promise or timer that the application starts and does not await can change state between steps, so the repeat can differ.
- State that lives outside `given`, such as a module variable, a cache or the call count of a Vitest mock, carries over between runs and can make a failure not repeat.
- A seed above 2^53 must be copied as text. `JSON.parse` turns a large number into a different number. The report guide shows how to read the seed of the JSON file exactly ([RP-7](spec-reporting.md#rp-7-get-the-result-as-json)).
- A developer who leaves `LEXLEGIS_SEED` set tests the same sequences each time.
- The shrinking rules in short: the three passes, the same-failure rule with the error type, and the limit of 1000 runs.

## Stakeholders and acceptance

The project owner is author, engineer and the only sign-off. Acceptance: every story has a passing integration test, each criterion marked "(each runner)" passes under node:test and under Vitest, and `doc/guide/replay.md` states the points above.

## Testing

The Given, When, Then criteria above are the scenarios. Each story has an integration test that runs real laws through a runner or through `npx --no -- lexlegis` ([testing rules](../rules/testing.md)). Tests read status, reason, message, seed, `runs` and steps from the record files: a test starts the runner in a child process with `LEXLEGIS_REPORT_DIR` set to a new temporary directory, and removes an inherited `LEXLEGIS_LAW`. All tests set `LEXLEGIS_SEED`, except the unset-seed test of RS-1, which removes an inherited value. Replay tests start separate processes. Seed parsing, the error type walk, block sizes, the value order (also the 700 example), the pair rule and identical candidates also have unit tests with a fake run function. The plan holds the table from story to test file.

## Dependencies

This feature needs the run loop of [`spec-execution.md`](spec-execution.md), the hooks of [`spec-reset.md`](spec-reset.md), conditions and computed choices of [`spec-law-authoring.md`](spec-law-authoring.md), and the records of [`spec-reporting.md`](spec-reporting.md). The record write needs the seed reading of RS-2, so the plan can build that small part first. This is a phase dependency, not a cycle between documents. The command criteria of RS-2 and the `--law` criterion of RS-3 wait for the command of [`spec-reporting.md`](spec-reporting.md).

## Assumptions and open questions

Decided by the specification and the ADRs: the variable name and range, a new seed for each law from `crypto.getRandomValues`, splitmix64 on `bigint`, the same sequence for the same seed, code and version, one repeat before shrinking, the same reason and error type, the three passes and their order, "smaller" as fewer steps or a smaller sum of distances, and at most 1000 runs after the repeat.

Settled here from best practice, all APV:

1. Leading zeros in the seed are valid. The rule of RS-2 is the regular expression `^[0-9]+$` and a `bigint` compare with the upper bound.
2. The details of the error type in "Terms and public API", except `<unreadable>`, which the [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10) decides.
3. The block sizes and order in RS-5, the value pass in RS-6 (order, target, bisection, strings, choices) and the pairs, order and amounts of "lower two integers". The [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10) makes this PRD their record. They stay APV only in that no trial has run them.
4. Identical candidates do not run again and are not counted (RS-8).
5. A repeat that skips a step but gives the same failure counts as a match.
6. The "did not repeat" text is part of the message, because the JSON report of the specification has no other field for it.
7. A string only becomes shorter. Its characters do not become simpler.

Open items:

Closed items. The text above follows each decision:

8. The error type walk that calls application code that throws: decided in the [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10). The entry is `<unreadable>`, and the walk stops.
9. The distance of a boolean, a string and a choice, and a `bigint` sum: decided in the [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10).
10. The details of the three passes: decided in the [ADR 0002 amendment](../adr/0002-own-generation-and-shrinking.md#amendment-2026-12-10). This PRD holds them, and a change needs a release note. The amendment also fixes the pair rule: each integer moves towards its own target, and a pair on opposite sides is skipped.
11. The seed in the JSON file: decided by the project owner on 2026-12-10. The JSON report writes the seed as a JSON number with its exact decimal digits, with its own serialization and not `JSON.stringify` on a `bigint`. Records store it as a decimal string. The report guide warns that `JSON.parse` in JavaScript loses digits above 2^53, and shows how to read it exactly. [RP-7](spec-reporting.md#rp-7-get-the-result-as-json) owns this. No specification change.

Still open:

12. The fixed sequence tests and the cross-runner test of RS-3 are not tried yet. The special-value chance and the limit of 1000 have no measurement. Recommended: run them in the first build phase, and record the fixed sequence in the test.
13. The fixtures of RS-6 and RS-9 are not tried yet. The margin of 319 in RS-9 is an estimate. Recommended: confirm the count with the unit test of block sizes before the integration test fixes `runs` at 1002.

This feature needs no change to the specification.

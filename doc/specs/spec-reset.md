# Reset PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Nothing is built against this PRD yet. The skeleton in `src/` calls both hooks, but it is not a reference for the behavior below. "APV" means "assumption pending validation". An APV item is the answer that this PRD uses until a trial or a test confirms it.

Prefix: `HK`

## Problem and goal

A law runs many times. An application often keeps state outside the law, for example rows in a database. If one run leaves state behind, a later run can fail or pass for the wrong reason. A seed can also stop reproducing the failure.

Goal: a TypeScript or JavaScript developer returns stored state to its start for every run, with sync or async code. The developer sees when that reset breaks and knows what it does not undo. Automated coding agents are secondary users. They need fixed hook names and messages that name the failed hook.

Success criteria:

- A law that writes to a database can start every run from the same stored state with only the two hooks.
- A broken hook never gives a passed law under node:test or Vitest. Documented limit 3 names the one case where the command can exit with 1 and not 2.
- A developer can read one page and see which effects remain after a run.

## Scope

| Topic | In or out | Document | Priority |
| --- | --- | --- | --- |
| `beforeRun` and `afterRun`, sync and async, their order and pairing | In | This file | Must |
| Hooks in repeat, shrinking and replay runs | In | This file | Must |
| Hook failures, the stop after them, and the failure that the output keeps (HK-5) | In | This file | Must |
| Content of the hook failure message (HK-6) | In | This file | Must |
| The page of reset limits (HK-7) | In | This file | Must |
| Core that needs no framework and no database (HK-8) | In | This file | Must |
| Shared hooks through a base class (HK-4) | In | This file | Next |
| Law class, name, factory, declarations, configuration errors | Out | [`spec-law-authoring.md`](spec-law-authoring.md) | |
| Run loop, limits, rejections, verification, errors of a run | Out | [`spec-execution.md`](spec-execution.md) | |
| Seeds, repeat, shrinking | Out | [`spec-replay-shrinking.md`](spec-replay-shrinking.md) | |
| Text report, records, JSON, exit codes, the command | Out | [`spec-reporting.md`](spec-reporting.md) | |
| A database adapter and its limits | Out | [`spec-database-adapter.md`](spec-database-adapter.md) | |
| Approval of changes to `laws/` | Out | [`spec-law-protection.md`](spec-law-protection.md) | |

Also out of scope:

- A built-in reset or database code in the core.
- Hook registration, and hooks around one action or around a whole law.
- An argument to a hook, a retry, or a time limit for one hook. The command has one time limit for the whole runner ([ADR 0005](../adr/0005-time-limit.md), [RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)).
- Reset for laws that run at the same time and share one database.

If time is short, cut HK-4 first. The library needs no code for it, because class inheritance does the work.

## Terms and public API

The [specification terms](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#terms) apply. This document adds:

| Term | Meaning |
| --- | --- |
| Hook | The `beforeRun` or `afterRun` method of a law |
| Settle | A promise settles when it resolves or rejects |
| Hook failure | A hook throws any value, or returns a promise that rejects with any value. This includes `undefined`, a string, a rejection and an `AssertionError` |
| Run failure | The reason, message and steps with which a run failed, together with the seed of the law. A configuration error found during a run counts, with its message |
| Command | `npx --no -- lexlegis`, see [ADR 0004](../adr/0004-command-runners-discovery.md) |
| Stop file | The file that a law creates in the report directory after a hook failure, so that later laws do not start. It holds the name of that law ([ADR 0004](../adr/0004-command-runners-discovery.md), [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)) |

`Law` has these methods ([ADR 0001](../adr/0001-public-api.md)). A law overrides them.

| Method | Purpose | Without an override |
| --- | --- | --- |
| `beforeRun(): void \| Promise<void>` | Runs before each run | Nothing happens |
| `afterRun(): void \| Promise<void>` | Runs after each run | Nothing happens |

The library awaits each hook until it settles. One run has this order:

1. `factory` gives a new law object.
2. `beforeRun`.
3. `given`.
4. `actions`, checks and steps.
5. `afterRun`.

The next run starts only after `afterRun` of this run settled.

The error that fails the test after a hook failure has the `name` `HookError`. `HookError` is not exported ([ADR 0001](../adr/0001-public-api.md)). A developer cannot catch it, because it fails the test after the law ended.

```ts
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node'; // or '@quodlex/lexlegis/vitest'
import { connect, Shop, type Db } from '../src/shop.ts'; // belong to the application

class StockNeverNegativeLaw extends Law {
  db: Db | undefined;
  shop!: Shop;

  override async beforeRun() {
    this.db = await connect();
    await this.db.query('BEGIN');
  }

  override async afterRun() {
    if (this.db === undefined) return; // beforeRun failed before connect ended
    try {
      await this.db.query('ROLLBACK');
    } finally {
      await this.db.close();
    }
  }

  given() {
    this.shop = new Shop(this.db!);
  }

  // actions() and check(c: C) use this.shop.
}

lawTest(() => new StockNeverNegativeLaw());
```

This reset is wrong if the application commits, or takes another connection from a pool.

## Requirements

The [Reset](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#reset) section of the specification defines the rules. The stories below add TypeScript behavior. All added behavior is APV until the build tests it.

This PRD owns these specification requirements: `beforeRun` and `afterRun` in the shape, Reset 1 to 5, the paragraph on HTTP and queue effects, and Reset 6 for the core. `spec-database-adapter.md` owns Reset 6 for the adapter. This PRD also owns the behavior cases "Hooks" and "Failed hook".

A criterion marked "(each runner)" depends on the test runner. It needs an integration test under node:test and one under Vitest ([testing rules](../rules/testing.md)). The other criteria need one integration test under either runner.

### HK-1 Reset stored state around every search run

As a developer, I want code that runs before and after each run, so that every run starts from the same stored state.

- Given a law with both hooks. When it does several runs. Then each run calls each hook once (each runner).
- Given one run. When the law runs. Then `beforeRun` comes before `given`, and `afterRun` comes after the last check.
- Given `beforeRun` sets a field. When `given`, an action, a check and `afterRun` of the same run read it. Then they get that value.
- Given async hooks that each await a timer of 10 milliseconds and append to a log. When the law does several runs. Then the log shows that no hook, `given`, action or check of one run starts before the previous part settled, and that `afterRun` of a run settles before `factory` is called for the next run.
- Given hooks that return nothing, and hooks declared `async`. When the law runs. Then both forms work.
- Given a law that overrides neither hook, or only one. When it runs. Then the run works.
- Given the two `factory` calls that only read the name and the limits ([ADR 0001](../adr/0001-public-api.md)). When the law runs. Then the library calls no hook on those objects.
- Given a configuration error that the library finds before the first run, for example an invalid `LEXLEGIS_SEED` or a limit of 0. When the law runs. Then the library calls no hook.
- Given a law that `--law` does not select. When the command runs. Then the library calls none of its hooks (each runner).
- Given hooks that roll back a transaction, and a law that writes a row. When all runs end. Then no run saw an earlier row and the database holds no row from the law.
- Given a law that passes and counts its hook calls (the "Hooks" [behavior case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md)). When it runs. Then the two counts are equal, and equal to `runs` in its record (each runner).
- Given the same law. When the command runs it. Then it exits with code 0 (each runner).

### HK-2 Clean up after a run that does not pass

As a developer, I want `afterRun` to run when a run does not pass, so that a failure does not leave state for the next run.

- Given a check fails. When the run ends. Then the library calls `afterRun` and waits for it to settle before it starts another run or reports the result.
- Given `given`, `actions`, a condition, a choice function, an action or a check throws, or returns a promise that rejects. When the run ends. Then the library calls `afterRun`.
- Given a configuration error that the library finds during a run, after it called `beforeRun`, for example a changed declaration. When the run ends. Then the library calls `afterRun`.
- Given `rejections` throws in a run, which is a configuration error ([LA-10](spec-law-authoring.md#la-10-check-optional-methods-and-limits)). When the run ends. Then the library calls `afterRun`.
- Given `factory` throws, or gives a value that [LA-1](spec-law-authoring.md#la-1-declare-and-run-a-law) rejects, in the call for a run. When the library stops. Then it calls no hook for that run.
- Given a run failed and `afterRun` succeeds. When the law reports. Then it gives the reason, message and steps of the run (each runner).

[`spec-execution.md`](spec-execution.md) owns the result of each of these failing parts, and [`spec-law-authoring.md`](spec-law-authoring.md) owns each configuration error. A process that ends can prevent `afterRun`. HK-7 documents this limit.

### HK-3 Reset the runs of shrinking and replay

As a developer, I want the same reset in shrinking and replay, so that a shortened or repeated failure comes from the same starting state.

- Given a failing law. When the library repeats and shrinks the sequence. Then every run that it starts calls both hooks, and the count of each equals `runs` in the record.
- Given a reported seed. When the developer replays it with `LEXLEGIS_SEED`. Then every run of that execution calls both hooks.
- Given stored state that both hooks reset. When the developer replays a failure. Then the same failure occurs again with the same steps.

Search, repeat, shrinking and replay use one run function, so no path can skip a hook.

### HK-4 Share one reset between laws

As a developer, I want to write a reset once and use it in many laws, so that no law has a different or missing reset by mistake.

- Given an abstract class that extends `Law` and overrides both hooks. When a law extends that class. Then the runs of the law call those hooks.
- Given a law that overrides an inherited hook and calls `await super.beforeRun()` or `await super.afterRun()`. When the law runs. Then both parts run in the order of the code, and the library waits for both.

The library does not detect these cases, and no error appears (HK-7 documents them):

- An override that does not call the inherited hook. The inherited reset does not run.
- An override that calls an async inherited hook without `await`. The library does not wait for it. The inherited reset can end after the next run started, and its rejection is unhandled.
- A misspelled hook name, for example `beforerun`. The method never runs. TypeScript reports it only when the method has `override` and `noImplicitOverride` is on.

### HK-5 Stop when a hook fails

As a developer, I want a hook failure to stop the search, so that I never trust a result from state that was not reset.

- Given `beforeRun` throws or rejects. When the law runs. Then the library does not call `given`, calls `afterRun` once and starts no other run (each runner).
- Given `afterRun` throws or rejects. When the law runs. Then the library starts no other run, also for repeat and shrinking (each runner).
- Given a hook throws a value that is not an `Error`, for example `undefined` or a string. When the law runs. Then it is a hook failure.
- Given a hook throws an instance of a class in `rejections`. When the law runs. Then it is still a hook failure.
- Given a hook throws an error with `name` `AssertionError`, from `node:assert` or from a failed `expect`. When the law runs. Then it is a hook failure and not a check failure (each runner).
- Given under Vitest a hook calls `expect` and it passes, and the checks verify nothing. When the law runs. Then the law fails as vacuous. A verification in a hook does not count ([ADR 0003](../adr/0003-verification.md)).
- Given a hook failure. When the law ends. Then the test of the law fails with a `HookError` that names the law and the failed hook. The record says `did not run`, with the hook failure as its cause. If the law found a failure before the hook failed, the record keeps that failure with its seed ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#hook-failures)). The library does not judge the law as passed, failed or vacuous (each runner).
- Given a search run failed and then its `afterRun` fails. When the law reports. Then the output shows the hook failure first, then the reason, message, steps and seed of that run.
- Given a hook fails during the repeat. When the law reports. Then the output shows the hook failure first, then the reason, message, steps and seed of the search run.
- Given a hook fails during shrinking. When the law reports. Then the output shows the hook failure first, then the reason, message, steps and seed of the best sequence so far. That is the last accepted candidate, or the repeat run if no candidate was accepted. A run with a hook failure is never accepted.
- Given the "Failed hook" [behavior case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md). When the law runs. Then `afterRun` ran (each runner).
- Given a hook failure under the command. When a later selected law, in the same file or in another file, reaches its test. Then it calls no `factory` and no hook, records `did not run` with a cause that names the law in the stop file, and fails its test with a message that names that law (each runner).
- Given `--law` selects a law that has a hook failure. When a law that is not selected reaches its test later. Then it records `filtered` and passes. It calls no `factory` and no hook.
- Given `lawTest` cannot create the stop file after a hook failure. When the law ends. Then this is a record error as [`spec-reporting.md`](spec-reporting.md) says, and the command exits with code 2.
- Given two laws in one Vitest file with `sequence.concurrent`, and both have a hook failure. When the runner runs the file. Then the laws run one at a time ([ADR 0004 amendment 5](../adr/0004-command-runners-discovery.md)): the first has a hook failure, the second does not run, and the stop file holds the name of the first.
- Given the "Failed hook" case, or a hook failure after an earlier law failed. When the command runs. Then it exits with code 2 and writes no JSON file (each runner).
- Given a hook calls `process.exit(0)`. When the command runs. Then it exits with code 2 (each runner). Under node:test the record stays `started`. Under Vitest, `process.exit` throws, which is a hook failure (APV, as [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) says for an action).

The stop file is named `stop` and holds the name of the law whose hook failed ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)). `lawTest` writes a temporary file and creates `stop` with `fs.linkSync`, so the first writer wins and no reader sees a part of the file ([ADR 0004](../adr/0004-command-runners-discovery.md#records)). The file name `stop` and the temporary file are APV. An `EEXIST` error means that another law won, and is not a record error. `lawTest` checks the `--law` filter first and the stop file second ([ADR 0004](../adr/0004-command-runners-discovery.md)). Results of laws that ended before the failure stay as they were. This story owns the behavior after a hook failure. [Records](spec-reporting.md#records) and [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) own the record content and the exit code, and state the same rules.

Without the command there is no report directory and no stop file. Under plain `node --test` or `vitest run`, other laws continue and the exit code is the code of the runner (documented limit 1).

### HK-6 Understand a hook failure

As a developer or a coding agent, I want the message to say how a hook broke and where, so that I can fix the reset.

- Given a hook throws an `Error`. When the library shows it. Then the message names the law, the hook and the run number, and holds the constructor name and the `message` of the error.
- Given a hook throws a value that is not an `Error`. When the library shows it. Then the message holds its `typeof` and `String(value)`.
- Given the thrown value cannot become text, for example an object with no prototype, or an `Error` whose `message` getter throws. When the library shows it. Then the message ends with `<type>: the value could not be converted to text`. The process continues, and after a failed `beforeRun` the library still calls `afterRun` once.
- Given a hook failure. When the test fails. Then the `cause` of the `HookError` is the thrown value, and the failure message holds the messages of the `cause` chain itself, because the TAP reporter of node:test drops the `cause` ([ADR 0004 amendment 2](../adr/0004-command-runners-discovery.md#amendment-2-2026-12-10)) (each runner).
- Given both hooks fail in one run. When the law reports. Then the output shows both, one on each line, `beforeRun` first.
- Given a configuration error found in the same run. When the law reports. Then its message follows the hook failure on a new line.
- Given a hook failure and a run that passed. When the law reports. Then the output also shows the seed of the law.

The run number counts, from 1, every run that the library started for the law: search, repeat and shrinking (APV). Example (APV):

```text
lexlegis: hook failure: law stock_never_negative, afterRun, run 3: Error: connection is closed
```

The command writes no JSON file after a hook failure, so the text output is the only copy of this information. [RP-5](spec-reporting.md#rp-5-read-the-text-report) owns how the command prints it.

### HK-7 Know what a reset does not undo

As a developer, I want a list of what stays after a run, so that I can replace or reset those effects before they mislead me.

- Given the repository. When a developer opens `doc/guide/reset.md`. Then it holds every fact and table row below and links to the [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#reset).
- Given a law whose hooks roll back a transaction and whose action also sets a module variable, writes a file and commits through a second connection. When the next run starts. Then all three changes remain.
- Given `afterRun` starts a promise that it does not await, and that promise rejects, in a law that otherwise passes. When the command runs. Then it exits with code 2 (each runner, APV).

The page must state these facts:

- The core resets nothing outside the new law object that `factory` gives. Hook code does all other reset. A `factory` that passes a shared object shares its state.
- Hooks run for every run, also in repeat, shrinking and replay, so a slow hook costs more.
- `afterRun` runs after a failed `beforeRun`. It must cope with a `beforeRun` that stopped part way.
- A hook must `await` every promise it starts. A promise that a hook does not await is not part of the reset, and its rejection is not a hook failure.
- The three undetected cases of HK-4. Use `override` and `noImplicitOverride`, and a lint rule for promises that are not awaited, such as `@typescript-eslint/no-floating-promises`.
- `beforeEach` and `afterEach` of node:test and Vitest run once for each law, not once for each run.
- Do not run laws at the same time, for example with `test.concurrent` or `sequence.concurrent`. Their runs share stored state, and a reset of one law undoes the state of another.
- A hook that never settles is not stopped by the library. Under the command, the time limit of [ADR 0005](../adr/0005-time-limit.md) stops the runner and gives exit code 2. Under a plain runner, the hook hangs (documented limit 4).
- Under Vitest, `expect.soft` in a hook is not supported (documented limit 3, [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Hooks can destroy data. The library does not check which database a hook uses. Use a disposable database.
- A hook error can hold application data or credentials. The library shows its text as the application wrote it, for example in CI logs. Do not put secrets in a hook error.
- Documented limits 1 to 4 below, with their effect on the exit code.

The page must list at least these effects:

| Remains after a run | What the developer can do |
| --- | --- |
| Sent HTTP requests, email, jobs on a queue | Replace the client or queue with a fake, or clear it in a hook |
| Module variables, singletons, `globalThis`, `process.env` | Restore them in a hook |
| Spies, mocks, fake timers and stubbed globals or environment variables of the test runner | Restore them in `afterRun`. The runner restores them per test, not per run |
| In-process caches and external caches | Create a new one or clear it in a hook |
| Files | Delete or recreate them in a hook |
| Timers, intervals, pending promises, workers and child processes that a run started. They can change stored state after `afterRun` and break reset and replay | Stop them and wait for them in `afterRun` |
| Writes that the application commits, or that use another connection, also from a connection pool | Use another isolation method. See the [open question](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#open-questions) |
| Statements that commit implicitly, and sequences that a rollback does not return (APV, depends on the database) | Recreate the database or do not depend on ID values |
| The real clock and the random numbers of the application | Inject a clock and a random source |
| Anything after a process ends: `process.exit`, an uncaught exception, a signal, a time limit of CI | Clean the state in `beforeRun` |

### HK-8 Use the core without a framework or a database

As a developer, I want the core to need no application framework and no database, so that I can use hooks with any application and storage ([Reset 5](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#reset)).

- Given the built entry point `@quodlex/lexlegis`. When a test follows all its static and dynamic imports. Then each import is a `node:` built-in module or a file of this package, and none is `node:test`, `vitest`, `node:sqlite` or a database package.
- Given `package.json`. When a test reads it. Then it has no `dependencies`, and `vitest` is only an optional peer dependency.
- Given a project that installs the packed package with no Vitest and no database package. When it runs a law with hooks that keep state in memory through `npx --no -- lexlegis --runner=node`. Then the hooks run as HK-1 says and the command exits with code 0.

## Non-functional requirements

- Performance: no target. Hooks run once for each run, and the library adds one `await` for each hook. Speed with a real database is an open question that [`spec-execution.md`](spec-execution.md) owns.
- Security and data safety: hooks are developer code that can destroy data. HK-7 documents the risk. The library takes no credentials.
- Privacy: the library sends nothing. A hook error can hold application data or credentials, and the library shows it as the application wrote it. The page must say so.
- Reliability: HK-2 and HK-5 protect against a false pass and against state that leaks between runs.
- Compatibility: Node.js 22.18 or later, tested on 22, 24 and 26. Vitest 5 or later. Laws without hooks work unchanged.
- Scale: not applicable. Concurrent runs are outside version 0.1.
- Boundaries: the core imports no test runner, no database code and no application framework. The package gets no runtime dependency ([architecture rules](../rules/architecture.md)).
- Observability: HK-6.

## UX and design

The interface is two methods and the output of the test runner or the command. There is no graphical interface, so responsive layout and visual accessibility do not apply. Messages are plain text and do not depend on color.

- First use: override both hooks in one law, then move them to a base class (HK-4).
- Empty state: no hooks, nothing happens.
- Errors: HK-5 and HK-6.
- Waiting: the library shows no progress for a slow hook.

## Documentation deliverables

- `doc/guide/reset.md`: the reset page of HK-7, with the example of this PRD.
- An entry for this PRD and for the reset page in [`doc/documentation_index.md`](../documentation_index.md).

## Stakeholders and acceptance

The project owner is the author, the engineer and the only sign-off. Acceptance: every story has a passing integration test, each "(each runner)" criterion passes under node:test and Vitest, and `doc/guide/reset.md` exists.

## Testing notes

Each story has integration tests that run real laws through `lawTest` or the command ([testing rules](../rules/testing.md)). Pure logic, for example message building, can also have unit tests with `node:test`.

- Fixture laws are under `laws/` of a fixture project. A test starts them in a child process, so a failing fixture or a hook that calls `process.exit` does not fail the suite. Fixtures write their hook calls to a file that the test names.
- Tests of the core use files and hand-written fakes as stored state.
- Tests that need a database use `node:sqlite`, which is built in, so the package gets no dependency (APV). The HK-7 test needs a second connection that commits while the run transaction is open. SQLite locks may prevent it. A trial must confirm the setup before the plan fixes it.
- Tests that depend on chance set `LEXLEGIS_SEED`.

| Specification requirement or case | Story |
| --- | --- |
| `beforeRun`, `afterRun` | HK-1, HK-4 |
| Reset 1 and 2 | HK-1, HK-3 |
| Reset 3 | HK-2 |
| Reset 4 | HK-5 |
| Reset 5 | HK-8 |
| Reset 6 (core), HTTP and queue effects | HK-7 |
| Case "Hooks" | HK-1 |
| Case "Failed hook" | HK-5 |

## Assumptions and open questions

Documented limits ([Language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits)). `doc/guide/reset.md` must state each one and its effect on the exit code.

1. Without the command, Reset 4 is not met. Plain `node --test` and `vitest run` do not stop other laws after a hook failure, and exit with 1, not 2. The test of the law still fails. Under the command, laws that already run at the same time continue to their end.
2. The process ends before the report: `process.exit`, an uncaught exception, a signal or a time limit of CI. The library cannot call `afterRun`, so Reset 3 cannot hold. Under the command the exit code is 2.
3. A hook reports an error only through a state of the test runner. Under Vitest, a failed `expect.soft` in a hook throws nothing, so the search does not stop and later runs can use state that was not reset. The test still fails. Under the command the exit code is 2 if the law passed, and can be 1 if the law failed. The [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10) accepts this: it gives the same result as in a check. An unhandled rejection from a promise that a hook did not await has the same effect.
4. A hook that never settles. `lawTest` sets no time limit, and under Vitest its test timeout stays 0 ([ADR 0004](../adr/0004-command-runners-discovery.md), [ADR 0005](../adr/0005-time-limit.md)). The trial of unit 04.0 showed that on Node.js 24 and 26 such a hook hangs the process even when nothing keeps the event loop alive. Only on Node.js 22 does node:test end the test. If a timer or a connection keeps the process alive, the command stops the runner when its time limit is reached (`--timeout`, 600 seconds by default) and exits with 2 ([RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)). Under a plain runner, the process waits until something outside it ends it. The guide tells the developer to set a time limit on the CI job.

APV, each with the answer used above:

1. `beforeRun` runs before `given` on the same law object. `afterRun` also runs after a failed `beforeRun`.
2. "Stop" means all laws that start later under the command, not only the law with the failed hook.
3. The file name `stop` and the temporary file of HK-5. The record state `did not run` after a hook failure, the content of the stop file and the cause of a later law are decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#hook-failures).
4. The run number and the message form of HK-6. The constructor name is used, not `name`, as in the error type of [ADR 0002](../adr/0002-own-generation-and-shrinking.md).
5. Both runners show the `cause` of a failed test.
6. An unhandled rejection in a hook makes the command exit with 2 when the law passes. ADR 0003 states this for application code. It is not tried for a hook under node:test, where the runner can attribute the rejection to the test of the law.

## Open items

Closed items. The text above follows each decision:

1. No time limit for a hook: decided in [ADR 0005](../adr/0005-time-limit.md). The command has `--timeout=<seconds>`, 600 by default, for the whole runner, and exits with 2 when it is reached ([RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)). Under a plain runner, a hook that never settles stays documented limit 4.
2. `expect.soft` in a hook: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). The library does not see it, and it gives the same result as in a check (documented limit 3). A trial that reads the Vitest test state around each hook is not part of version 0.1.
3. The record state after a hook failure, the content of the stop file and the cause of a later law: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#hook-failures). HK-5 and [Records](spec-reporting.md#records) state them in the same way.

No item is still open.

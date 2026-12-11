# Reporting PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Nothing is built yet against this PRD. The skeleton in `src/` has no command, no records and no JSON report. "APV" means "assumption pending validation". A criterion marked APV rests on a choice or a runner fact that no trial has shown yet. Prefix: `RP`.

## Problem and goal

A law of a TypeScript or JavaScript developer fails. The developer needs to know the broken rule, the calls that broke it and how to repeat them. A CI (continuous integration) job needs to know if the laws passed, failed or did not run. node:test and Vitest each return 1 for a failed test, a file that does not load and a crash. Neither writes a lexlegis report, and neither sees law names across files ([ADR 0004](../adr/0004-command-runners-discovery.md)).

Goal: a developer finds the broken rule from the report, under node:test and under Vitest. If the command knows that a law did not run, the build is never green. The known gaps are in [Language limits](#language-limits) and [Open items](#open-items). A second user is a program, such as a CI step or a coding agent. It needs a fixed JSON shape and exit codes that it can trust.

Success criteria:

- The [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md) gives its expected reason, last step and exit code through the command, under each runner.
- Each "did not run" case in RP-3 and RP-4 ends with exit code 2, under each runner where the case can occur.
- Each JSON report has the shape in the [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#report).

## Scope

| Topic | In or out | Document | Priority |
|---|---|---|---|
| Records, the stop file check, text report, failure text under a plain runner, printed seed | In | this file | Must |
| The `lexlegis` command, how it drives node:test and Vitest, exit codes | In | this file | Must |
| JSON report and `--json` | In | this file | Must |
| `--law` | In | this file | Must (the specification requires it) |
| `--runner` | In | this file | Must ([ADR 0004](../adr/0004-command-runners-discovery.md)) |
| `--timeout`, the time limit of the command | In | this file | Must ([ADR 0005](../adr/0005-time-limit.md)) |
| Duplicate law names | In | this file | Must |
| Conformance wiring in CI | In | this file | Must |
| README, install guide, report guide | In | this file | Must |
| Law declaration, `lawTest`, law names, discovery rules in `laws/`, declaration errors | Out | [`spec-law-authoring.md`](spec-law-authoring.md) | |
| Run loop, limits, rejections, verifications, vacuity, error messages | Out | [`spec-execution.md`](spec-execution.md) | |
| Reset hooks, the behavior after a hook failure, the write of the stop file | Out | [`spec-reset.md`](spec-reset.md) | |
| `LEXLEGIS_SEED`, seed choice, repeat, shrinking | Out | [`spec-replay-shrinking.md`](spec-replay-shrinking.md) | |
| Database adapter | Out | [`spec-database-adapter.md`](spec-database-adapter.md) | |
| Approval of changes and the user CI workflow | Out | [`spec-law-protection.md`](spec-law-protection.md) | |

Also out of scope for 0.1:

- HTML and JUnit formats, and JSON on standard output.
- Colour, progress display and translation.
- Report history.
- A time limit for one law or one hook ([ADR 0005](../adr/0005-time-limit.md)).
- A `--config` option for Vitest, and other runner options on the command line.
- Support for Vitest projects (the `projects` setting). The command exits with 2 when the configuration has it (RP-3, [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- A test runner other than node:test and Vitest.

## Terms and public API

The [specification terms](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#terms) apply. [ADR 0004](../adr/0004-command-runners-discovery.md) decides the command, discovery, records and exit code rules. [ADR 0001](../adr/0001-public-api.md) decides the package and the API. This PRD adds no exported name.

| Term | Meaning |
|---|---|
| Runner | node:test or Vitest |
| Plain runner | A runner that the developer starts without the command, such as `node --test` or `vitest run` |
| Law file | A file under `laws/` that discovery finds ([LA-9](spec-law-authoring.md#la-9-find-laws-in-laws)) |
| Record | The internal file that one `lawTest` test writes for the command |
| State | `started`, `passed`, `failed`, `filtered` or `did not run` |
| Selected law | Each law, or the one law that `--law` names |
| Stop file | The file in the report directory that marks a hook failure ([HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails)) |
| Lexlegis report | A regular file that holds a JSON object with exactly the keys `spec` and `laws` |
| Complete execution | An execution of the command with exit code 0 or 1 |

| Public surface | Purpose |
|---|---|
| `npm install --save-dev @quodlex/lexlegis` | Adds the package and the bin `lexlegis` to a project |
| `npx --no -- lexlegis [--json=<file>] [--law=<name>] [--runner=node\|vitest] [--timeout=<seconds>]` | Runs the laws. The documentation and every example show `npx --no -- lexlegis`, so that npx never downloads a package with that name ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)), and `--` makes npm pass every option to the command ([amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)) |
| `node --test`, `vitest run` | Run the laws without the command, with the limits of RP-1 |

`LEXLEGIS_REPORT_DIR` and `LEXLEGIS_LAW` are internal. The documentation does not show them as settings.

### Records

The command creates a temporary report directory with mode 0700 and passes its path in `LEXLEGIS_REPORT_DIR`. It passes the `--law` value in `LEXLEGIS_LAW`. It removes an inherited value of both before it starts the runner.

A record is a JSON file. It holds: law name, test file path, state, seed, reason, message, runs, steps, and cause (why the law did not run). Each step holds the action name, the inputs in declared order and `rejected`. The types are in `src/record.ts`, which the core, the runner entry points and the command share.

If `LEXLEGIS_REPORT_DIR` is empty or unset, there is no record, and `lawTest` ignores `LEXLEGIS_LAW`. With the directory set, `lawTest` does these steps in this order when its test runs:

1. Creates one record file in the directory with a random name that ends in `.json`, with mode 0600. It writes the law name, the test file path and the state `started`. The test file path is `t.filePath` under node:test and `ctx.task.file.filepath` under Vitest.
2. If `LEXLEGIS_LAW` does not select the law, writes `filtered` and passes.
3. If the stop file exists, writes `did not run` and returns.
4. Reads `LEXLEGIS_SEED` or takes a new seed ([RS-1](spec-replay-shrinking.md#rs-1-get-a-seed-for-every-execution), [RS-2](spec-replay-shrinking.md#rs-2-reject-a-bad-seed)). A bad value gives `did not run`.
5. Adds the seed to the record.
6. Calls the factory for the declarations, and then runs the law.

At the end it writes the final record to a temporary file in the same directory and renames it over the record file, so no partial record remains. The seed is written as a decimal string. The inputs of each step are written as JSON text that the library encoded before the call (RP-6). The command never parses a seed or an input into a JavaScript `number`, so no digit changes on the way.

| How the `lawTest` test ends | State | The record also holds |
|---|---|---|
| Each run passes and the law is not vacuous | `passed` | Seed, runs |
| Reason `check`, `error` or `vacuous` | `failed` | Seed, reason, message, runs, steps |
| `--law` does not select the law | `filtered` | Nothing more |
| A configuration error, before or during a run, also an invalid `LEXLEGIS_SEED` | `did not run` | The configuration error message as cause |
| A hook failure | `did not run` | The hook failure as cause |
| The stop file exists | `did not run` | A cause that names the law in the stop file, which is the law whose hook failed |
| The process ends, the runner abandons the test, or the final rename fails | `started` | Seed, if `lawTest` already chose it |

A `did not run` record also keeps an earlier failure of the same law, if one exists: reason, message, steps, seed and runs. This applies to a hook failure during shrinking. The stop file holds the name of the law whose hook failed. These hook failure rules come from the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10). [HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails) owns the behavior and states the same rules. This section owns the record. With an invalid `LEXLEGIS_SEED` there is no seed, so the record and the text report show none. A configuration error is never `failed`.

A record error is any failure to create, write or rename the record, or to find out if the stop file exists. A stop file that does not exist is not an error. On a record error, `lawTest` fails its test with the cause and the law name. It does not call the factory for a run if the error comes before the law starts. No other marker is necessary. One `lawTest` call is one test, so a record error leaves either no record or a `started` record, and both give exit code 2 (RP-3).

The command links a record to a test by the test file path and the test name. It reads only the `.json` files of its own directory. A file there that it cannot parse is a record that cannot be read. It removes the directory when it ends.

## Requirements

The specification sections [Report](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#report), [Exit codes](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#exit-codes) and [Command](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#command) define the rules. The stories add TypeScript behaviour. A criterion that depends on the runner names the runner, or says "under each runner". Each such criterion needs an integration test for each runner ([testing rules](../rules/testing.md)).

### RP-1 See a failure under a plain runner

As a developer, I want the failure report under `node --test`, `vitest run` or my editor, so that I can debug at once.

- Given a failing law, when a plain runner runs it, then the test fails and the error message is the failure block of RP-5, including the seed and the replay line. This applies under each runner.
- Given a passing law, when a plain runner runs it, then the test passes and `lawTest` prints nothing.
- Given a law, when a plain runner lists its tests, then the test name is the law name.
- Given no `LEXLEGIS_REPORT_DIR`, when a law runs, then `lawTest` writes no record and ignores `LEXLEGIS_LAW`. A law with any `LEXLEGIS_LAW` value runs.
- Given a law with a configuration error, when a plain runner runs it, then the test fails with the message and the output never calls the law passed. This applies under each runner.
- Given a hook failure, when a plain runner runs the law, then the test fails, and the message keeps the content that [HK-6](spec-reset.md#hk-6-understand-a-hook-failure) requires.
- Given `LEXLEGIS_REPORT_DIR` names a path where `lawTest` cannot create the record, when a law that would pass runs, then the test fails with the cause, and no run of the law starts. This applies under each runner.
- Given the report directory disappears while the law runs, when `lawTest` cannot rename the record, then the test fails and the message names the cause.
- Given the stop path in the report directory is a symbolic link to itself, so `lawTest` cannot check for the stop file, then the test fails with the cause. The law does not run.
- Given a configuration error or an invalid `LEXLEGIS_SEED` and a report directory, when the test ends, then the record is `did not run` and its cause is the message.

This PRD builds the stop file check. [HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails) builds the write.

A plain runner keeps its own exit codes, detects no duplicate names, writes no JSON and does not stop other laws after a hook failure ([Language limits](#language-limits), row 2).

### RP-2 Get a trustworthy pass or fail

As a developer, I want one command with the specification exit codes, so that CI can act on the result.

- Given that each selected law passes and no case of RP-3 or RP-4 applies, when the command ends, then it exits with 0. This applies under each runner.
- Given that each selected law ran, one or more failed and no case of RP-3 or RP-4 applies, when the command ends, then it exits with 1. This applies to `check`, `error` and `vacuous`, under each runner.
- Given the faulty wallet, when the command ends under each runner, then the code is 1 and the reason is `check`.
- Given the same run, when the report appears, then the last step is a `withdraw` that leaves -1.
- Given the reported seed in `LEXLEGIS_SEED`, when the command runs again with the same runner, then the steps are the same.
- Given the corrected wallet, when the command ends under each runner, then the code is 0.
- Given `npx --no -- lexlegis` in a project that installed the package, when the command exits with 2, then the shell sees 2. The same holds for `npm exec lexlegis`.
- Given `npx --no -- lexlegis` in a project that did not install the package, when it runs, then it downloads nothing and exits with 1 ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- Given an inherited `LEXLEGIS_REPORT_DIR` or `LEXLEGIS_LAW`, when the command starts, then it removes the value.
- Given `LEXLEGIS_SEED`, when the command runs, then it passes the value to the laws unchanged and does not validate it.
- Given a law in a `.test.mts` file and a law in a `.test.cjs` file that uses `require`, when the command runs under each runner, then both laws run and appear in the report.

Runner choice:

- Given `--runner=node` or `--runner=vitest`, then the command uses that runner.
- Given no `--runner` and a `package.json` in the current directory that lists `vitest` in `dependencies` or `devDependencies`, then the command uses Vitest.
- Given no `--runner` and no such entry, or no `package.json`, then the command uses node:test.
- Given no `--runner` and a `package.json` that is not valid JSON, then the command exits with 2 and names the file (RP-3, [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- Given `--runner=node` and no Vitest installed, when the command runs, then the laws run. The command imports `vitest/node` only when Vitest is the runner.

How the command drives node:test:

- It calls `run()` from `node:test` with the list of law files, `isolation: 'process'` and `concurrency: 1`, and reads the event stream. One file runs at a time.
- Given `NODE_OPTIONS` with a test filter, then the command exits with 2 before the runner starts (RP-3, [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).

How the command drives Vitest:

- It calls `startVitest('test')` from `vitest/node` with the project configuration. It replaces the test files with the law files, `watch` with `false`, `fileParallelism` with `false` and the reporters with its own reporter, which reads `onTestRunEnd`.
- Under Vitest, `lawTest` registers its test with a timeout of 0. Given a configuration with `testTimeout: 1000` and a law that takes 3 seconds, when the command runs, then the law passes.
- Given a configuration with an alias that a law file imports, when the command runs, then the law runs. The command keeps aliases, plugins and setup files.
- Given a Vitest configuration with a custom reporter, when the command runs, then that reporter does not run and the command output is unchanged.

The command runs in the current directory. A user starts it at the project root. The command does not check this, so a test can start it in a fixture directory that has its own `laws/` and `package.json`.

Application output (`console.log` and writes to the process streams in a test process) does not appear on standard output, so it cannot mix with the report (APV). For each cause of RP-3, the command writes on standard error the error that the runner reports for the test or file, as the runner gives it.

### RP-3 Know when laws did not run

As a developer, I want exit code 2 and a cause when laws did not run, so that no untested rule looks passed.

When the command meets a case below, then it exits with 2 and prints the cause on standard error. Code 2 wins over code 1. Each case needs an integration test under each runner named in its row.

| Given | Runners | How the runner shows it | Extra "then" |
|---|---|---|---|
| `laws/` is missing or holds no law file | Each | No runner starts | The cause names `laws/` |
| Law files exist and no record of a selected law exists | Each | The records | |
| `--law` matches no law | Each | The records | The cause lists the known names |
| A configuration error from any PRD, also an invalid `LEXLEGIS_SEED`. The record is `did not run` | Each | The records | The cause names the law |
| A hook failure ([HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails)) | Each | The records | The output keeps all content that HK-5 and [HK-6](spec-reset.md#hk-6-understand-a-hook-failure) require. A later law names the law in the stop file |
| A record is `did not run` for any other cause | Each | The records | The cause of the record appears |
| A record stays `started` | node:test | An action calls `process.exit(0)`: the file gives `test:pass` and the law test gives no event. Or the process is killed | The cause names the law and the seed |
| A record stays `started` | Vitest | The worker ends during the law | The cause names the law and the seed |
| An error outside the awaited promise, such as a throw in a timer ([ADR 0003](../adr/0003-verification.md)) | Each | node:test fails a test or reports an error outside a test. Vitest reports an unhandled error | The cause names the file |
| The runner reports a skipped or todo test under `laws/`, also one that is not a law | node:test | `test:pass` with `skip` or `todo` set | The cause names the test |
| The same | Vitest | State `skipped`: `test.skip`, `ctx.skip()`, `test.todo`, `describe.skip`, the other tests of a file with `test.only`, and tests that `bail` did not start | The cause names the test |
| A law file fails to load: a syntax error, a missing import, a throw at the top level, or a `lawTest` call whose law name is a configuration error | node:test | One `test:fail` for the file | The cause names the file. The runner error appears |
| The same, or a setup file that throws | Vitest | A failed module with no test | The cause names the file. The runner error appears |
| A test failed, and no failed law record explains it. For example, a test that is not a law fails, or a law uses `expect.soft` ([ADR 0003](../adr/0003-verification.md)) | Each | A failed test with a `passed` record or no record | The cause names the test |
| A test under `laws/` passed and has no record. It is not a law | Each | A passed test with no record | The cause names the test |
| A record cannot be read, or names a test that the runner did not report | Each | The records and the reported tests | The cause names the record and its law if known |
| The runner cannot start: Vitest is the runner and is not installed or is below version 5, the Vitest configuration throws, or `run()` throws | Each | No event stream or no `onTestRunEnd` | The runner error appears |
| The command is interrupted by `SIGINT` or `SIGTERM` | Each | | No test process remains. The report directory is removed |
| A law file that the command found has no record and no test that the runner reported: a file with no `lawTest` call, or a file that ends the process at the top level | Each | The law file list, the records and the reported tests | The cause names the file ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)) |
| The same, for a file that a Vitest `exclude` setting removes | Vitest | No test for the file | The cause names the file ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)) |
| `NODE_OPTIONS` holds `--test-name-pattern`, `--test-skip-pattern`, `--test-only` or `--test-shard` | Each | No runner starts. The command checks this first | The cause names the option. No law runs ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)) |
| The Vitest configuration has `projects` | Vitest | No law runs | The cause says that version 0.1 does not support `projects` ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)) |
| No `--runner`, and `package.json` in the current directory is not valid JSON | Each | No runner starts | The cause names `package.json` ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)) |
| The time limit is reached | Each | The command stops the runner | As [RP-13](#rp-13-limit-the-time-of-the-command) says ([ADR 0005](../adr/0005-time-limit.md)) |

Rules and further criteria:

- A failed test is explained only if a `failed` record links to it. A record links to a test only if the file path and the test name are the same.
- Given an action that spawns `node --test` on a fixture law with the inherited environment, so that a foreign record appears in the report directory, when the command ends, then the code is 2, because the record names a test that the runner did not report.
- Given a law that fails and a later test in the same file that calls `process.exit(1)` under node:test, when the command ends, then the code is 2 and the cause names the file. node:test reports one failure for the file and no event for either test (unit 06.2 result).
- Given a law under Vitest whose action calls `process.exit(0)`, when the command ends, then the law is `failed` with reason `error`, because Vitest throws an error from `process.exit` (APV). The code is 1.
- Given a Vitest configuration with `retry: 1` and a law that fails, when the command ends, then the code is 1 and the report shows the failure. `lawTest` sets `retry: 0` on each law, because a retry draws a new seed and could hide the failure (ADR 0004 amendment 5).
- Given a law file with `test.only` on a test that is not a law, when the command runs under each runner, then each law runs, or the code is 2.
- The command returns 0 only if it holds one or more selected records and each is `passed`. It does not infer a pass from the absence of a failure.
- Partial run: given law `a_fails` and law `b_broken` with no action, when the command ends under each runner, then the code is 2.
- In that case, no JSON file exists. The text report shows the failure and seed of `a_fails`.
- Given a directory `laws/` with no law (no laws), when the command ends under each runner, then the code is 2 and no JSON file exists.
- Given a law file that the runner does not report at all, or that reports no test, when the command ends under each runner, then the code is 2 and the cause names the file. Examples: a file with no `lawTest` call, a file that calls `process.exit(0)` at the top level under node:test, and a file that a Vitest `exclude` setting removes ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- Given `NODE_OPTIONS=--test-name-pattern=a_passes` and two laws, when the command runs under each runner, then the code is 2, no law runs and the cause names `--test-name-pattern`. The same holds for `--test-skip-pattern`, `--test-only` and `--test-shard`.
- Given a Vitest configuration with `projects`, when the command runs with `--runner=vitest`, then the code is 2 and no law runs.
- Given a `package.json` that is not valid JSON and no `--runner`, when the command runs, then the code is 2 and no law runs. Given the same file and `--runner=node` or `--runner=vitest`, then the command does not read `package.json` for the runner choice.

### RP-4 Keep law names unique

As a developer, I want the command to reject two laws with one name, so that a report entry and `--law` point at one law.

- Given two law classes with one name in two files, when the command ends under each runner, then it exits with 2 and names the law and both files.
- Given two `lawTest` calls for one law class in one file, when the command ends under each runner, then it exits with 2.
- Given duplicate names and `--law` for any law, when the command ends, then it exits with 2. A filtered law still writes a record with its name, so the command sees the duplicate.
- Given two laws with the same name, when the command ends under each runner, then neither is shown as passed.

[LA-7](spec-law-authoring.md#la-7-give-each-law-a-stable-name) defines how a name comes from a class. This story owns the duplicate rule. The command detects a duplicate from the records ([ADR 0004](../adr/0004-command-runners-discovery.md)). `lawTest` does not detect it in one process, because that needs a mutable module variable, which the [architecture rules](../rules/architecture.md) forbid. Plain `node --test` and `vitest run` therefore do not detect duplicate names. The report guide must state this limit and that CI must use the command.

### RP-5 Read the text report

As a developer, I want a text report of each law, so that I can see what broke and what a green result covers.

- Given a complete execution, when the command ends, then standard output lists each selected law in name order. The order compares the names by UTF-16 code units, as the JavaScript default sort does.
- Given a failed law, when the report appears, then it shows name, reason, seed, runs, message, numbered steps and a replay line.
- Given a rejected step, when it appears, then it has the mark `(rejected)`.
- Given a failed law with no step, when the report appears, then it says that no step ran.
- Given a passed law, when the report appears, then it shows name, `PASSED`, seed and runs, and nothing else.
- Given a complete report, when it ends, then a summary line gives the counts of laws, passed and failed, and the exit code.
- Given that each law passes, when the report ends, then it says that no failure was found. It does not say "correct" or claim proof ([ADR 0002 of the specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/adr/0002-search-for-counterexamples-not-proof.md)).
- Given the replay line, then it is `LEXLEGIS_SEED=<seed> npx --no -- lexlegis --law=<name>`. If the developer gave `--runner`, the line repeats it. Under a plain runner (RP-1), the line is the same.
- Given exit code 2 after the runner started, when the report appears, then standard output lists each selected law that has a readable record, in name order. A `filtered` law is not listed.
- In that report, a `passed` or `failed` record has its normal block. A `did not run` or `started` record has the label `DID NOT RUN`.
- A `DID NOT RUN` block shows the name, the seed if one exists, and the cause. For a `started` record the cause is that the test process ended or the runner stopped the test before the law finished. If the time limit was reached, the cause says so (RP-13).
- Given a `did not run` record that keeps a failure, then the block shows the cause first. Then it shows `failure before the stop` with reason, runs, message, numbered steps and the replay line. All of this goes to standard output.
- In that report, the summary counts the listed laws as passed, failed and did not run. It says `Incomplete`. It never says that no failure was found, also when each listed law passed.
- A law that the runner never reached has no record and is not counted. The summary says that other laws can be missing.
- Standard error also names the cause of each exit code 2, as RP-3 says.
- Given a usage error or a `--json` path that RP-8 rejects, then there is no report, because no law ran.
- Given any report, when it appears, then it has no colour codes.

The `runs` value is the number of runs that the search and shrinking started, including the repeat. A call of the factory that reads declarations is not a run. The message content for each reason belongs to [`spec-execution.md`](spec-execution.md), [`spec-replay-shrinking.md`](spec-replay-shrinking.md) and [`spec-law-authoring.md`](spec-law-authoring.md).

```text
FAILED balance_never_negative (check), seed 48213, 17 runs
  balance is -1
  1. withdraw(amount: 101)
  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative

1 law: 0 passed, 1 failed. Exit 1.
```

An example with exit code 2. A hook failed during shrinking of the second law:

```text
PASSED a_passes, seed 7, 500 runs

DID NOT RUN balance_never_negative, seed 48213
  lexlegis: hook failure: law balance_never_negative, afterRun, run 18: Error: connection lost
  failure before the stop (check), 18 runs
    balance is -1
    1. withdraw(amount: 101)
    replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative

2 laws: 1 passed, 0 failed, 1 did not run. Incomplete: other laws can be missing. Exit 2.
```

### RP-6 Read any input value safely

As a developer, I want each input value in a readable and safe form, so that no value can break the report.

`Gen.choice` can return any JavaScript value. The library encodes each input before it calls the action, so an action that changes the value does not change the report. Both reports and the failure text of RP-1 use this mapping (APV):

| JavaScript value | In the report |
|---|---|
| `null`, boolean, string, finite number | The same JSON value. `-0` is `0` |
| `bigint` | The exact integer |
| Array, or an object whose prototype is `Object.prototype` or `null` | A JSON array or object, with the same mapping for each entry. An object has its own enumerable string keys in their order |
| `undefined`, `NaN`, `Infinity`, `-Infinity` | The string `"undefined"`, `"NaN"`, `"Infinity"`, `"-Infinity"` |
| Any other object, such as a class instance, `Date` or `Map` | The string `"[object <constructor name>]"` |
| Function, symbol | The string `"[function]"`, `"[symbol]"` |
| A value seen again inside itself (a cycle), or nested deeper than 10 levels | The string `"[cycle]"` or `"[deep]"` |
| The entries of an array after the first 100 ([ADR 0004 amendment 6](../adr/0004-command-runners-discovery.md#amendment-6-2026-12-10)) | One string `"[<n> more]"`, with the count of those entries |
| The keys of an object after the first 100 | One key `"[more]"` with the string `"[<n> more]"` |
| Each value after the first 10 000 values of one input | The string `"[more]"` |
| A value whose encoding throws, for example a getter that throws | The string `"[unreadable]"` |

- Given a value from the table in a failing step, when both reports appear, then both show the mapped form.
- Given an object input, when the library encodes it, then it calls no `toJSON` or `toString` method of it.
- Given an action that changes its array input, when the report appears, then it shows the value that the library passed.
- Given the string `<a&b>`, when both reports appear, then they show `<a&b>`.
- Given a `bigint` input of 2^63 - 1, then the record, the text report and the JSON file hold the same digits.
- Given a string with a lone surrogate, when the JSON file is written, then it is valid JSON with the escape `\udXXX`.
- Given a value in a failing step, when both reports appear, then they show the same encoding. In the text report, inputs keep the declared order.
- Given a control or format character in a name, input, message or cause, when the text report appears, then it is escaped. This includes the `cause` of a `DID NOT RUN` block and a kept failure.
- Given such a character in a cause, law name, test name or file path, when the command names it on standard error (RP-3, RP-5, RP-8), then it is escaped.
- Given such a character, when `lawTest` fails its test under a plain runner (RP-1), then the message escapes it.
- Given a hook that throws an error with the character `U+001B`, when the command ends, then neither stream holds that character from lexlegis text. The `DID NOT RUN` block shows `\x1b`.
- Given a message or cause with more than one line, then each line has the indent of its block, so it cannot pass as a report line.

A character is escaped if its Unicode general category is `Cc` (control) or `Cf` (format, such as `U+202E`), or if it is a lone surrogate. The escape is the JavaScript form: `\xHH` below `U+0100`, otherwise `\uHHHH`. Line breaks in a message or cause stay. In a name, a line break is escaped. The core and the command use one function for this.

These stay raw: the runner error that the command relays on standard error (RP-2) and what the application or the runner writes itself. They can hold terminal control sequences, as under a plain runner. The report guide says this. The JSON file follows the JSON rules and is not terminal text.

### RP-7 Get the result as JSON

As a developer or a coding agent, I want the result as JSON, so that a program can read it without a text parser.

- Given `--json=<file>` and exit code 0 or 1, when the command ends, then the file has the [specification shape](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#report). This applies under each runner.
- In that file, `spec` is `"0.1"` and there is no extra field. Each law has only the fields that the specification names, in its order: `name`, `status`, `reason`, `message`, `seed`, `runs`, `steps`.
- Given the same execution, when the file is written, then its laws, values and name order match the text report.
- Given a passed law, then it has no `reason`, `message` or `steps`.
- Given a failed law with no step, then `steps` is `[]`.
- Given a step with no input, then `input` is `{}`.
- Given any law, then `seed` is present as a JSON number with the exact decimal digits of the seed, also above 2^53. The command writes it with its own serialization from the decimal string of the record, not with `JSON.stringify` on a `bigint`. No specification change is needed.
- Given the seed `9223372036854775807`, when the command writes the file under each runner, then the file text holds `"seed": 9223372036854775807` with exactly those digits, and the file is valid JSON.
- Given a new file, then its mode is 0600.
- Given no `--json`, then the command writes no report file.
- Given exit code 2, then the command writes no JSON file.

### RP-8 Keep my files safe

As a developer, I want the command to remove only an old report, so that I lose no file and read no old result.

The command does these before any law runs, after it parsed all options.

- Given a lexlegis report at the path, then the command removes it.
- Given any other file, a directory or a symbolic link at the path, then it stays, no law runs and the code is 2. A symbolic link stays also when it points at a lexlegis report.
- Given a file at the path that is not valid JSON, or is a JSON object with other keys, then it is "any other file".
- Given a parent directory that is missing or not writable, then no law runs and the code is 2.
- Given a write that fails after the laws ran, then the code is 2 and no partial file remains. The command writes a temporary file with mode 0600 in the same directory and links it at the path ([ADR 0004 amendment 8](../adr/0004-command-runners-discovery.md)).
- Given a file that appears at the path while the laws run, then it stays, no report is written and the code is 2.
- Given a usage error, then the command changes no file.
- Given the [Other file](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md) case, a `--json` path that holds a file that is not a lexlegis report, when the command runs with each runner, then the file does not change, no law runs, no record is written and the code is 2.

A relative path starts at the current directory. Only the owner can read the new file, because a report can hold secrets.

### RP-9 Run one law

As a developer, I want to run one law by the name in the report, so that I can work on one failure.

- Given `--law=a_passes` and a failing law `b_fails`, when the command ends under each runner, then the code is 0.
- In that case, only `a_passes` ran and only it is in the reports.
- Given a law that is not selected, when its test runs, then `lawTest` writes a `filtered` record and the test passes. It calls no factory for a run, and it does not skip the test.
- Given a name that no law has, then the code is 2.

A file that fails to load, a skipped test or an unexplained failure in `laws/` still gives 2 with `--law`.

### RP-10 Control the command safely

As a developer, I want a wrong command line to stop the command, so that a wrong CI step is never green.

- A usage error is `--help`, an unknown option, a repeated option, an empty or missing value, a runner name other than `node` or `vitest`, a `--timeout` value that is not a whole number of 0 or more, or another argument.
- Given a usage error, then the code is 2 and usage appears on standard error. No law runs and no file changes.
- Given `--law balance_never_negative` (a value after a space), then it is a usage error. Only the form `--option=value` is accepted ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- Given `SIGINT` or `SIGTERM` while a law runs, when the command ends, then the code is 2, standard error says that the command was interrupted, no test process remains and no JSON file is written. This applies under each runner.

The command parses options with `parseArgs` from `node:util` in strict mode, or with code of the same strictness.

### RP-11 Trust the library

As a user of lexlegis, I want its CI to run the conformance cases, so that it follows the specification.

- Given a change to the library, when CI runs on Node.js 22, 24 and 26, then it runs the wallet case and each [behavior case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md) under node:test and under Vitest, through the command.
- Given one failed case, then the CI job fails.
- Given the CI file, then it runs the command tests as a user that is not root, so that the test of a directory that is not writable runs.

This PRD owns the cases Wallet (all four results, RP-2), No laws (RP-3), Partial run (RP-3), Selected law (RP-9) and Other file (RP-8). Other PRDs own the other cases, one story each:

| Case | Story |
|---|---|
| Rejected action | [EX-10](spec-execution.md#ex-10-fail-a-law-that-never-accepts-an-action) |
| No verification, Late verification | [EX-11](spec-execution.md#ex-11-fail-a-law-that-verifies-nothing) |
| Unexpected error | [EX-7](spec-execution.md#ex-7-fail-on-an-unexpected-error) |
| Check after rejection | [EX-6](spec-execution.md#ex-6-declare-rejections) |
| Condition | [LA-4](spec-law-authoring.md#la-4-limit-when-an-action-is-available) |
| Changed declaration | [LA-6](spec-law-authoring.md#la-6-keep-declarations-the-same-in-every-run) |
| Hooks | [HK-1](spec-reset.md#hk-1-reset-stored-state-around-every-search-run) |
| Failed hook | [HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails) |
| Invalid seed | [RS-2](spec-replay-shrinking.md#rs-2-reject-a-bad-seed) |

Each owner asserts status, reason and steps from records first, and adds exit code and JSON assertions when the command exists.

### RP-12 Start from the documentation

As a new user, I want a README and an install guide that work as written, so that I get a first result.

- Given an empty npm project, when the developer follows `doc/guide/install.md` with node:test, then the wallet law fails with code 1. The same holds with Vitest.
- Given the fixed wallet, when the command runs again, then it exits with 0.
- Given `README.md`, then it says what lexlegis is and that a pass is not proof.
- The README also shows installation, the wallet example, the command and the warning about secrets. It says that CI must use the command.
- Given the install guide, the README and each other guide page, then each example starts the command as `npx --no -- lexlegis`, so that `npx` cannot download a package from the registry and npm passes every option to the command ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)).
- Given `doc/guide/report.md`, then it states each row of [Language limits](#language-limits) with its effect on the exit code. It also describes the text report, the JSON file, exit codes, options, runner choice, input encoding, the limits of plain runners, and this warning: a report can hold secrets or personal data, so do not publish it as a public CI artifact.
- Given the report guide, then it says that a seed or an integer input can be larger than 2^53, and that `JSON.parse` in JavaScript loses its digits. It shows how to read the exact digits in JavaScript (RP-7).
- Given the report guide, then it says that version 0.1 supports Linux and macOS, and not Windows ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- Given the report guide, then it says that `expect.soft` in a law gives exit code 2, and that a Vitest `bail` or setup file can give exit code 2, and that a law is never retried.
- Given `doc/documentation_index.md`, then it lists this PRD and both guides.

### RP-13 Limit the time of the command

As a developer, I want the command to stop a run that hangs, so that a CI job ends with exit code 2 and not at the time limit of the CI host.

[ADR 0005](../adr/0005-time-limit.md) decides the rules. The fixtures use an action that awaits a promise that never settles, while a timer keeps the process alive.

- Given no `--timeout`, when the command runs, then the time limit is 600 seconds. A unit test of the option parser shows the default.
- Given `--timeout=2` and the hanging fixture, when the command runs under node:test, then it stops the runner and its child processes, and exits with 2 within a few seconds after the limit. The text report names the law whose record is `started` and says that the time limit was reached. No JSON file exists, and no test process remains. The same holds under Vitest.
- Given `--timeout=3` and two laws that each take 2 seconds, when the command runs under each runner, then it exits with 2, because the limit covers the whole execution of the runner, not one law.
- Given `--timeout=2`, a law `a_fails` that fails at once and a later law that hangs, when the command runs under each runner, then it exits with 2, and the text report keeps the failure and seed of `a_fails`.
- Given `--timeout=0` and a law that takes 3 seconds, when the command runs under each runner, then the law passes and the code is 0, because `0` means no limit.
- Given `--timeout=-1`, `--timeout=1.5`, `--timeout=abc` or `--timeout=`, when the command runs, then it is a usage error (RP-10). The code is 2 and no law runs.
- Given a law under Vitest with the time limit of the command, when `lawTest` registers it, then its test timeout is still 0. `lawTest` sets no time limit of its own.
- Given the report guide, then it says that a law that runs for more than 10 minutes needs `--timeout`, and that plain `node --test` and `vitest run` have no time limit, so the CI job needs one when it uses a plain runner.

## Language limits

The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits) allows these cases. The report guide must state each row.

| Specification case | In this package | Exit code of the command |
|---|---|---|
| 1. The test process ends before the library can report | node:test: `process.exit`, a fatal error, a kill or no memory during a law. Vitest: the worker ends. The command stops a hung law at its time limit (RP-13). Under a plain runner, a hung law hangs until the CI job limit | 2, from the `started` record or the time limit. Under Vitest, `process.exit` in an action is a failure with reason `error` and gives 1 (APV) |
| 2. The runner runs the laws without the command | `node --test` and `vitest run` return 1 for a failed law, a file that does not load and a crash. They detect no duplicate name, write no JSON and do not stop other laws after a hook failure | The runner's own code. A skipped law can give 0 |
| 3. The runner skips a law without a signal | A file in `laws/` whose name discovery does not match, such as `wallet.spec.ts` | 0 if the other laws pass |
| 4. The language tool fails to start the command | `npx` cannot find or start the bin. Without `--no`, `npx` can download another package named `lexlegis` | 1 ([ADR 0004](../adr/0004-command-runners-discovery.md)). No lexlegis code runs |
| 5. A hook reports an error only through a runner state | Under Vitest, a failed `expect.soft` in a hook throws nothing, so the search does not stop ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10), documented limit 3 of [`spec-reset.md`](spec-reset.md#assumptions-and-open-questions)) | 2 if the law passed. 1 if the law failed, because its `failed` record explains the failed test |
| 6. The runner cannot stop other laws after a hook failure | Without the command (row 2). Laws in one Vitest file never run at the same time ([ADR 0004 amendment 5](../adr/0004-command-runners-discovery.md)) | The runner's own code |
| 7. The runner never gives a law to the library | A law class with no `lawTest` call, or a `lawTest` call in a function that no code calls, in a file that has another law. A law file with no record and no reported test gives 2 (RP-3) | 0 if the other laws pass |
| 8. Project code imitates or changes the output or the filters of the runner | A setup file, plugin or law file that changes `test`, test names, `LEXLEGIS_LAW`, the report directory or the runner event stream. A test filter in `NODE_OPTIONS` is detected and gives 2 (RP-3) | 0 is possible |
| 9. Output looks like the end of a test run when the process dies | Not known to apply. The command reads events and records, not text lines. A forged event stream is row 8 (APV) | |

Also documented:

- An error that application code throws outside the promise that the library awaits gives 2 ([ADR 0003](../adr/0003-verification.md)).
- These cases give 2 under the command, with a cause (RP-3, [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)): a law file with no record and no reported test, a test filter in `NODE_OPTIONS`, a Vitest configuration with `projects`, and a `package.json` that is not valid JSON while the command detects the runner.
- A hook failure records `did not run` and keeps a failure that the law found before it. Later laws record `did not run` and name the law in the stop file ([Records](#records), [HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails)).
- The command accepts only the form `--option=value` (RP-10).
- The command stops at its time limit, 600 seconds by default. Plain runners have no time limit (RP-13, [ADR 0005](../adr/0005-time-limit.md)).
- Version 0.1 supports Linux and macOS. Windows is not supported.

## Non-functional requirements

- Performance: no target. Nothing is measured. node:test runs one file at a time and Vitest has `fileParallelism: false` (ADR 0004), so two files do not use one database at the same time.
- Security: the command runs developer code with the same trust as the runner. RP-6 escapes control and format characters in the text that lexlegis formats. Relayed runner errors and application output stay raw. RP-8 stops the loss of other files. The CI examples stop `npx` from installing a package from the registry.
- Privacy: messages and inputs can hold secrets or personal data. The command sends nothing over a network. It writes only the temporary report directory (mode 0700, records 0600) and the `--json` file (0600). The runners write their own caches.
- Reliability: RP-3, RP-4 and RP-8 protect against a false pass and a stale report. Record writes use a rename and JSON writes a link, so no partial file remains.
- Scale: one sequence at most for each law. Long strings stay complete.
- Observability: standard error names the cause of each exit code 2.
- Platforms: version 0.1 supports Linux and macOS, and not Windows, because file modes and signals behave differently there ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)). CI runs on Linux with Node.js 22, 24 and 26.
- Boundaries: the package has no runtime dependency. `src/cli/` imports the core and `src/record.ts`, and the core never imports the command or an entry point. The command imports `vitest/node` only when Vitest is the runner. `src/cli/main.ts` only calls a function that takes arguments, writers and the environment and returns the exit code. Tests use hand-written fakes for the writers and the environment.
- Rollout: a new package with no users to migrate. The `spec` field states the specification version. The specification is a draft, so the shape can change. The record format is internal. The command and the library come from one package version.

## UX and design

The interface is a command, plain text and a JSON file. There is no graphical interface or design system, so responsive layout does not apply.

- First use: `npm install --save-dev @quodlex/lexlegis`, write a law in `laws/`, run `npx --no -- lexlegis`.
- Empty state: no law found gives code 2 with a cause that names `laws/`.
- Waiting: the report appears when the runner ends. There is no progress display.
- Success: RP-5 says that no failure was found.
- Errors: each cause names the law, test or file if the command knows it.
- Output streams: the report goes to standard output. Causes, usage and relayed runner errors go to standard error.
- Accessibility: words carry each status. No meaning depends on colour.
- Reuse: node:test and Vitest run the laws. `node:util` `parseArgs`, `node:fs` and `JSON` do the rest, with a small encoder for `bigint` and the RP-6 mapping.

## Stakeholders and acceptance

The project owner is author, engineer and the only sign-off. Acceptance: each story has a passing integration test, under each runner where the story depends on the runner. Each owned conformance case passes in CI under both runners. The language limits are in the report guide.

## Dependencies

- RP-3 needs the configuration errors of [`spec-law-authoring.md`](spec-law-authoring.md), the seed validation of [`spec-replay-shrinking.md`](spec-replay-shrinking.md), and the hook failure and stop file write of [`spec-reset.md`](spec-reset.md).
- RP-2 needs discovery from [`spec-law-authoring.md`](spec-law-authoring.md).
- [`spec-database-adapter.md`](spec-database-adapter.md) and [`spec-law-protection.md`](spec-law-protection.md) need the command for their exit code tests.

## Open items

Closed items. The text above follows each decision:

1. A law file with no record and no reported test: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10). Exit code 2 (RP-3).
2. `npx --no -- lexlegis`: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10) and [amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10). The trials show that `npx --no` downloads nothing, exits with 1 when the bin is not installed and keeps exit code 2, and that only the form with `--` passes every option to the command. Every example shows it (RP-12).
3. Vitest `projects`: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10). Exit code 2 (RP-3).
4. `package.json` that is not valid JSON during runner detection: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10). Exit code 2 (RP-2, RP-3).
5. Platforms: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10). Linux and macOS are supported, Windows is not. CI tests Linux.
8. Test filters in `NODE_OPTIONS`: the trial of the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10) shows that the children obey the filter and give no event for a removed test. The command exits with 2 before the runner starts (RP-3).
11. Only the `--option=value` form: decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10) (RP-10).
12. The time limit: decided in [ADR 0005](../adr/0005-time-limit.md). This PRD owns `--timeout` (RP-13).
13. The seed in the JSON file: decided by the project owner on 2026-12-10. The file holds a JSON number with the exact decimal digits, written by its own serialization. Records hold a decimal string. The report guide warns about `JSON.parse` and shows how to read the exact digits (RP-7, RP-12). No specification change.

Still open:

6. APV: the RP-6 value mapping, including the depth limit of 10 and the strings for values that JSON cannot hold. No ADR decides it. A trial must also show that a Vitest `expect` diff or a node:test assertion message does not re-encode the RP-1 failure text. Recommended: accept the mapping of RP-6 as written.
7. APV: Vitest throws an error from `process.exit` inside a test, so a call in an action is reason `error`. ADR 0004 shows only that Vitest fails the test. Recommended: a trial with Vitest 5. If Vitest ends the worker instead, the record stays `started` and the code is 2.
9. APV: under node:test, a `test.only` in a law file without the `only` option of `run()` either runs every test or reports the others as skipped. Both give a safe result. A trial must show which, on each Node.js version.
10. APV: the command hides application output from standard output. A trial must show that `run()` and a Vitest reporter without `onUserConsoleLog` keep it away from standard output on each runner.

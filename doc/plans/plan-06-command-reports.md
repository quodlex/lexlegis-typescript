# Plan 06: Records, command and reports

**Status: Proposed.** Sequences RP-1 to RP-10 and RP-13 of the [reporting PRD](../specs/spec-reporting.md) with [ADR 0003](../adr/0003-verification.md), [ADR 0004](../adr/0004-command-runners-discovery.md) and [ADR 0005](../adr/0005-time-limit.md). RP-11 and RP-12 are in [plan 09](plan-09-conformance-release.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). **Units 06.0 and 06.1 come before plans 04 and 05. Units 06.2 to 06.6 come after them.**

## Scope

**In scope:** records and their write in `lawTest`, the failure text under a plain runner, input encoding and escaping, the command in `src/cli/`, the node:test driver with `run()`, the Vitest driver with `startVitest`, the exit code decision, text and JSON reports, `--json`, `--law`, `--runner`, `--timeout`, and interrupts.

**Out of scope:** HTML, JUnit, JSON on standard output, colour, progress, history, `--config` and other runner options, Vitest `projects`, Windows. The guides and the README (plan 09).

## Assumptions this plan makes (flagged, not decided)

1. Core files: `src/record.ts` (types, from 03.2), `src/lawtest.ts` (record steps), `src/encode.ts` (RP-6 mapping), `src/escape.ts` (the one escape function), `src/report.ts` (the failure block and pass line that `lawTest` and the command share).
2. Command files: `src/cli/main.ts` only calls `runCommand(args, stdout, stderr, env): Promise<number>` in `src/cli/command.ts`. Also `args.ts` (`parseArgs` of `node:util`, strict), `discover.ts`, `node-runner.ts`, `vitest-runner.ts`, `decide.ts` (pure exit code decision over reported tests and records), `text.ts`, `json.ts`. `vitest-runner.ts` imports `vitest/node` only with a dynamic import when Vitest is the runner.
3. `package.json` gets `"bin": { "lexlegis": "dist/cli/main.js" }`. `main.ts` starts with a `#!/usr/bin/env node` line.
4. The helper of 01.3 gains `runCommand(project, args, env)`, which starts `node_modules/.bin/lexlegis`. RP-2 also runs `npx --no -- lexlegis` and `npm exec lexlegis`.
5. Nothing in this plan can be cut. ADR 0005 makes `--timeout` a Must.

## Unit 06.0: Trial (can change the design, can run early)

**Why first:** the drivers rest on runner details that ADR 0004 tried only in part (PRD open items 6, 7, 9 and 10, LP open item 6).

- Vitest 5 reporter: the arguments of `onTestRunEnd`, the state and errors of a module that throws at load, a setup file that throws, `exclude`, `bail`, `retry: 1`, `test.only`, unhandled errors, and how the test file path and test name appear.
- Which configuration files `startVitest('test')` loads from the project root: `vitest.config.*`, `vite.config.*`, a workspace file.
- `run()` of node:test with a `test.only` in a law file and no `only` option, on Node.js 22, 24 and 26.
- Application output: `run()` with `isolation: 'process'` and a Vitest reporter without `onUserConsoleLog` keep `console.log` and `process.stdout.write` of a test off the standard output of the command.
- A failure text in a thrown `Error`: does a node:test or Vitest message or diff change it?
- Stop: abort `run()` with its `signal`, and close Vitest, at a time limit and at `SIGINT`. Show that no test process remains. Also a law under Vitest whose action awaits a promise that never settles while nothing keeps the process alive (EX-8 APV).

**Tests:** throwaway code with hand-written record files, in Docker.

**Observability and rollback:** record each case or gap in this plan. A gap that ADR 0004 or ADR 0005 does not allow needs an ADR change before 06.2.

**Acceptance:** each case is shown, or the gap is recorded with the owner decision.

### Result (2026-12-10)

Run in Docker with Vitest 5.1.2. The Vitest cases ran on Node.js 24.22. The node:test cases ran on Node.js 22.22, 24.22 and 26.15 with the same result on each. The trial code was throwaway and is not part of this repository. Two results need an owner decision before 06.2 (items 4 and 7 below). Neither changes ADR 0004 or ADR 0005.

1. Vitest reporter. `onTestRunEnd(modules, errors, reason)` gives each module with `moduleId` (the absolute path), `state()` and `errors()`, and each test with `name`, `fullName`, `result().state` and `result().errors`. A test in `describe('group')` has the name `inner name` and the full name `group > inner name`.
   - A module that throws at load: module `failed` with the error, no test.
   - A setup file that throws: each module `failed` with the setup error, no test.
   - `exclude` in the configuration still removes a law file when the driver replaces `include` with the law files. The file gives no module at all (the ADR 0004 amendment case: exit code 2).
   - `bail: 1`: `reason` is `interrupted`. The modules after the failure stay `queued` with no test.
   - `retry: 1`: a test that fails once and then passes is `passed`, with `retryCount` 1 and the first error still in `errors`. A test that always fails is `failed` with each error.
   - `test.only`: the other test of the file is `skipped`.
   - A timer that throws after the test settled: the test is `passed`, `reason` is `failed`, and the error is in the `errors` argument (unhandled errors).
2. Configuration files that `startVitest('test')` loads from the project root: `vitest.config.ts` alone, `vite.config.ts` alone, and `vitest.config.ts` before `vite.config.ts` when both exist. A `vitest.workspace.ts` file is not loaded. `projects` in `vitest.config.ts` is loaded and applied, and the driver sees it in `vitest.config.projects`. This confirms the assumption of LP open item 6: LP-1 needs no workspace file.
3. `run()` of node:test with `test.only` in a law file and no `only` option: every test runs and passes, and a `test:diagnostic` says `'only' and 'runOnly' require the --test-only command-line option.` The same on 22, 24 and 26. This answers RP open item 9: every test runs, which is the safe result.
4. Application output (RP open item 10).
   - node:test, `run()` with `isolation: 'process'`: `console.log`, `console.error`, `process.stdout.write` and `process.stderr.write` of a test arrive only as `test:stdout` and `test:stderr` events. Nothing reaches the standard output of the command. Shown.
   - Vitest, a reporter without `onUserConsoleLog`: `console.log` and `console.error` do not appear. **Gap:** `process.stdout.write` of a test reaches the standard output of the command, and `process.stderr.write` reaches its standard error. The APV of RP open item 10 does not hold for direct stream writes under Vitest. Owner decision: accept it as a documented limit, or find another way in 06.3. This line of work stopped here.
5. Failure text in a thrown `Error` with a line break and a control character: under node:test the `test:fail` error is an `ERR_TEST_FAILURE` (`testCodeFailure`) whose `message` and `cause.message` equal the thrown text. Under Vitest `result().errors[0].message` equals the thrown text. Neither runner changes it. The trial threw a plain `Error`, as 03.2 requires, and did not use `assert` or `expect`.
6. Stop under node:test. A test that awaits a promise that never settles while an interval keeps the process alive. Aborting `run()` with its `signal`, from a timer (time limit) and from a `SIGINT` handler, gives one `test:fail` for the file with `failureType` `testAborted`, then the stream ends. No test process remains. The same on 22, 24 and 26.
7. Stop under Vitest, with the same test and a timeout of 0.
   - `vitest.close()` alone does not return: it still waited after 22 seconds. `vitest.cancelCurrentRun(...)` and then `vitest.close()` returns in about 50 ms, and no test process remains. `onTestRunEnd` gets `reason` `interrupted` and the module state `passed`, so only the record (`started`) shows that the law did not finish.
   - **Gap:** `createVitest` adds its own `SIGINT` listener, which ends the process with exit code 130 before the command can report. With that listener removed (`process.removeAllListeners('SIGINT')` after `createVitest`), the command's own handler cancelled, closed and exited with 2, and no test process remained. ADR 0005 and RP-10 need exit code 2, so 06.6 must remove or replace the Vitest listener. Owner decision: accept this use of an undocumented detail. `SIGTERM` was not tried.
   - When the driver process is killed, the Vitest worker ends with it.
8. A law under Vitest whose action awaits a promise that never settles while nothing keeps the process alive (EX-8 APV): Vitest does not end the test. It ran until the time limit of 15 seconds, then stopped as in item 7. So under the command this law gives exit code 2 only at `--timeout` (600 seconds by default), as ADR 0005 says. The EX-8 APV holds through the time limit.

## Unit 06.1: Records and plain runner output

**Why here:** reset and replay assert on records. Needs 03.2.

- Complete the record steps of the PRD "Records" section in `src/lawtest.ts`: create the file with mode 0600 and `started`, the `--law` filter (empty until 06.5), the stop file check, the seed, the factory. Write the final record by a rename.
- Record errors fail the test with the cause and the law name. A path that cannot be created, a vanished directory, and a stop path that is a symbolic link loop.
- `src/encode.ts`: inputs encoded before the call, to JSON text in the record. `src/escape.ts`: `Cc`, `Cf` and lone surrogates, `\xHH` or `\uHHHH`.
- `src/report.ts`: the failure block and the replay line of RP-5. Replace `formatReport` of the skeleton `engine.ts`.

**Tests:** `test/rp-plain-runner.*.test.ts`. `test/unit-encode.test.ts` and `test/unit-escape.test.ts`.

**Observability and rollback:** each record error names the cause and the law. Revert.

**Acceptance:** RP-1 tests and the RP-6 parts that records and plain runner output show pass.

### Result (2026-12-10)

- `src/lawtest.ts` (`runTest`) follows the record steps of the PRD. With `LEXLEGIS_REPORT_DIR` set (an empty value counts as unset), it creates the record file `<random>.json` with mode 0600 and the state `started`, then checks the stop file, then reads the seed and writes it into the `started` record (temporary file and rename) before it calls the factory. At the end it renames the final record over the file. The `--law` filter is a marked place in the code, empty until 06.5.
- Stop file check: `lawTest` reads `stop` in the report directory. If it exists, the law records `did not run` with the cause `lexlegis: law <name> did not run: law <other> had a hook failure`, calls no factory and no hook, and fails its test. A missing file is not an error. Any other read error (for example `ELOOP`) is a record error. Unit 04.4 writes the file.
- Record errors: creating the record, writing the seed, the final write and the rename, and the stop file read. Each fails the test with `lexlegis: record error: law <name>: <cause>`. An error before the run means that no run starts.
- `src/encode.ts`: `encode(value)` gives the JSON text of the RP-6 mapping, with the depth limit of 10, `[cycle]`, `[deep]` and `[unreadable]` (for the one entry whose getter throws). It calls no `toJSON` or `toString`. `src/run.ts` encodes each input before the call. A report step and a record step now hold `input`: each input name with the JSON text of its value, in declared order. A `bigint` keeps its exact digits.
- `src/escape.ts`: `escape(text, lines)` escapes `Cc`, `Cf` and lone surrogates as `\xHH` below U+0100, otherwise `\uHHHH` for each UTF-16 unit. With `lines`, a line break stays. `lawTest` escapes every message that it gives the runner.
- `src/report.ts`: `failureBlock` (the RP-5 block: name, reason, seed, runs, the message with each line indented, the note of a failure that did not repeat, numbered steps with `(rejected)`, `no step ran`, and the replay line `LEXLEGIS_SEED=<seed> npx --no lexlegis --law=<name>`), and `hookFailureText` for 04.2. `formatReport` of `src/engine.ts` is removed. The pass line and the replay line with `--runner` are for the command (06.4).
- Note: [ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10) changed the replay line to `LEXLEGIS_SEED=<seed> npx --no -- lexlegis --law=<name>`.
- Tests: `test/rp.cases.ts`, called by `test/rp-plain-runner.node.test.ts` and `test/rp-plain-runner.vitest.test.ts`, 6 cases each, with the fixture `test/fixtures/rp/plain-runner/`. They cover the failure block and replay line, a passing law that prints nothing, the test name, the RP-6 mapping in the record and in the failure text (with a 2^63 - 1 `bigint`, a lone surrogate, `<a&b>`, a changed array, no `toJSON` call, an escaped `\x1b` and `U+202E`, indented message lines), no report directory, an invalid seed, a path that cannot be created, a vanished directory, a stop path that is a symbolic link loop, and an existing stop file. Unit tests: `test/unit-encode.test.ts`, `test/unit-escape.test.ts` and `test/unit-report.test.ts`.
- Changed tests: `test/unit-run.test.ts`, `test/unit-shrink.test.ts`, `test/behavior.test.ts` and `test/wallet.test.ts` read the encoded inputs. `test/ex.cases.ts` (EX-1) matches the new step form `1. mutate(n: 7)`, and its check for `999` now looks for `n: 999`, because a duration in the runner output held the digits 999. Under node:test the EX-8 `process.exit` law now leaves a `started` record with its seed.
- `stryker.config.json` lists the three new modules. Mutation was not run.
- Commands: see the definition of done of the batch in unit 04.2 of [plan 04](plan-04-reset.md).
- Remains: the record links to reported tests (06.2), the text report and JSON with the same encoding and escaping (06.4), and the `--law` filter (06.5).

## Unit 06.2: Command, node:test driver and exit codes (high risk)

**Why here:** needs 05.4, 04.2 and 02.2.

- `args.ts`: the four options, only the `--option=value` form, usage errors of RP-10.
- `discover.ts`: law files under `laws/` with the five endings (no `.test.cts`, ADR 0004 amendment 2). Runner choice from `package.json`, which must be valid JSON. The `NODE_OPTIONS` check.
- The report directory (mode 0700), `LEXLEGIS_REPORT_DIR` and `LEXLEGIS_LAW`, removal of inherited values, removal of the directory at the end.
- `node-runner.ts`: `run()` with the law files, `isolation: 'process'`, `concurrency: 1`. Collect reported tests from the event stream.
- `decide.ts`: every RP-3 row that node:test shows, and RP-4. Code 2 wins. Return 0 only if each selected record is `passed`. Causes go to standard error, escaped.
- Add the exit code assertions that other plans send here for node:test.

**Tests:** `rp-command`, `rp-did-not-run`, `rp-duplicate`, `rp-usage` (node files). `test/unit-cli-args.test.ts`, `test/unit-cli-decide.test.ts` with hand-written tests and records.

**Observability and rollback:** standard error names the cause of each code 2. Revert.

**Acceptance:** the node:test files of RP-2, RP-3, RP-4 and RP-10 pass, except the deferred criteria.

### Result (2026-12-10)

Units 06.2 to 06.6 were built in one batch. The commands of the batch are in the result of 06.6.

- `src/cli/main.ts` only calls `runCommand(args, stdout, stderr, env)` of `src/cli/command.ts` and exits with its code. `package.json` has the bin `lexlegis` (`dist/cli/main.js`), and `npm run build` makes the file executable.
- `src/cli/args.ts`: `parseArgs` in strict mode with tokens. A repeated option, the form `--option value`, an empty value, `--`, an argument, an unknown option (also `--help`), another runner and a `--timeout` that is not `^[0-9]+$` are usage errors. The default time limit is 600.
- `src/cli/discover.ts`: the law files under `laws/` with the five endings, the runner choice from `package.json` (a file that is not valid JSON stops the command), and the test filters of `NODE_OPTIONS` (also with `_` in the name).
- `src/cli/command.ts`: the order is options, `NODE_OPTIONS`, runner choice, the `--json` path (RP-8), law files. Then it creates the report directory with `mkdtemp` (mode 0700), sets `LEXLEGIS_REPORT_DIR`, sets or removes `LEXLEGIS_LAW` in the environment that the runner inherits, runs the driver, reads only the `.json` files of the directory, decides, writes the reports and removes the directory.
- `src/cli/node-runner.ts`: `run()` with the absolute law file paths, `isolation: 'process'`, `concurrency: 1` and the stop signal. **Found:** the `file` of a test event is the place of the `test()` call, which is `dist/runners/node.js` for each law. Node.js 24 and 26 add `entryFile`, Node.js 22 does not. With one file at a time, the events of a file come after `run()` dequeues that file, so the driver gives each test the file that it dequeued last. This rests on the event order, which Node.js does not document. A file that ends without its own result is reported as a test whose name is the file path: a fail is a file that failed to load or an error outside a test, with the `test:stderr` and `test:diagnostic` output of that file relayed. Suites and `subtestsFailed` events are not tests.
- `src/cli/decide.ts`: `parseRecord` checks the form of a record (decimal digits for the seed, JSON text for each input), and `decide` gives the exit code and the causes of RP-3 and RP-4. A record links to a test by the file path and the test name. A failed test is explained by a linked `failed` record. A linked `did not run` or `started` record already gives code 2, so it adds no second cause. A law whose name is not unique is not listed in the report, so it is never shown as passed.
- **Found:** a law that fails and a later test in the same file that calls `process.exit(1)` under node:test. The file process ends before it reports, so `run()` reports only one failure for the file and no event of either test. The code is 2, but the cause names the file, not the later test as RP-3 says. Proposed PRD change: "the cause names the file".
- **Found:** a `package.json` that is not valid JSON also stops Node.js itself (`ERR_INVALID_PACKAGE_CONFIG`) when it loads a law file. With `--runner`, the command does not read the file, and the code is 2 from the load failure. The test checks that the cause is not the one of the runner choice.
- Test helper: `runCommand(project, args, { env, command, signalWhen })` starts `node_modules/.bin/lexlegis` (which `copyFixture` now links as npm does) or another command such as `npx`. `runCommandJson` adds `--runner` and `--json` and reads the file. `processesOf(out)` lists the processes that still have the `OUT` of a run in their environment.
- Tests: `test/cli/cli.cases.ts` with the fixture `test/fixtures/rp/cases/` (each test keeps only the law files of its case). `test/cli/rp-command.*.test.ts` (8 tests each: 1 skipped under node:test and 2 under Vitest, because they belong to the other runner), `test/cli/rp-did-not-run.*.test.ts` (10 each, 1 skipped), `test/cli/rp-duplicate.*.test.ts` (1 each), `test/cli/rp-usage.*.test.ts` (3 each). Unit tests: `test/unit-cli-args.test.ts` (3) and `test/unit-cli-decide.test.ts` (6).
- Deferred assertions added here: EX-8 exit code 2 for the timer throw and the forced exit (`test/ex-outside.*.test.ts`), the exit codes of the five conformance cases of plan 03, RS-2 exit code 2, LA-12 exit code 2.
- Not tested: `run()` that throws. Under `npx --no lexlegis`, the test gives a positional argument as the usage error, because `npx` takes `--help` for itself.
- Note: [ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10) changed the form to `npx --no -- lexlegis`, which passes every option to the command.

### Follow-up (2026-12-10)

- The node:test driver no longer depends on the event order. `src/cli/node-runner.ts` now calls `run()` once for each law file, one file after another, with the same options (`isolation: 'process'`, `concurrency: 1`, the stop signal). Every event of a call belongs to that one file, so the driver gives each test the file of the call. Node.js 22 has no `entryFile`, so this works on 22, 24 and 26 alike.
- The time limit and the interrupt handlers stay in `src/cli/command.ts` and cover the whole command: one signal aborts the running call, and no later file starts. After a stop, only the failure that `run()` reports for the aborted file is dropped. A file that failed before the stop keeps its failure.
- Test: `rpDuplicate` in `test/cli/cli.cases.ts` (`test/cli/rp-duplicate.*.test.ts`) now also checks that the two files with the law name `dup` give exactly one cause, the duplicate, and no "which the runner did not report" or "has no record" cause. A driver that gives a test the file of another call fails this test. This was shown with a temporary change that gave each test the file of the first test.
- Commands: see the definition of done of the step 12 batch in unit 08.2 of [plan 08](plan-08-law-protection.md).

## Unit 06.3: Vitest driver

**Why here:** the same decision, a second source of reported tests.

- `vitest-runner.ts`: `startVitest('test')` with the project configuration, the law files as `include`, `watch: false`, `fileParallelism: false`, its own reporter. Exit 2 for `projects`, a missing Vitest, or Vitest below 5.
- Map modules and tests of `onTestRunEnd` to the reported tests of `decide.ts`.
- Add the Vitest exit code assertions that other plans send here.

**Tests:** the Vitest files of `rp-command`, `rp-did-not-run`, `rp-duplicate` and `rp-usage`.

**Observability and rollback:** as 06.2.

**Acceptance:** the Vitest files of RP-2, RP-3, RP-4 and RP-10 pass, except the deferred criteria.

### Result (2026-12-10)

- `src/cli/vitest-runner.ts` imports `vitest/node` with a dynamic import, from the package, so the command and `lawTest` load the same Vitest. It needs Vitest 5 or later (`version`). It calls `createVitest` with `root`, the law files as `include` (paths relative to the root), `watch: false`, `fileParallelism: false`, `sequence.concurrent: false` and its own reporter, then `start()`. This is what `startVitest` does, split so that the driver can refuse `projects` before any law runs. The driver removes the `SIGINT` and `SIGTERM` handlers that `createVitest` adds.
- The reporter reads `onTestRunEnd`: each module with errors is a file that failed to load, each test of `allTests()` is a reported test (`pending` and `skipped` count as skipped), and each unhandled error is an error outside a test, with `VITEST_TEST_PATH` when Vitest gives it.
- **Found:** when the configuration `exclude` removes every law file, `start()` throws `TestsNotFoundError` ("No test files found"). The driver then reports no test, so the decision names each law file that has no record and no reported test.
- **Found:** Vitest does not run the files in name order. A test that needs an order keeps the laws in one file.
- Tests: the Vitest files of `rp-command`, `rp-did-not-run`, `rp-duplicate` and `rp-usage`. Vitest cases: the alias, `testTimeout: 1000` with a law of 3 seconds, a custom reporter that does not run, `retry: 1` (a second record with the same name), `exclude`, a setup file that throws, `projects`, a configuration that throws, a worker that is killed during a law (`started`), `expect.soft` (EX-9, `test/ex-verification.vitest.test.ts`).
- The timer throw of EX-8 under Vitest was tried with a delay of 0 only: the command exits with 2. The case of 03.0 with a delay after the last test of the run is not tried, and the owner decision of plan 03 stays open.
- Not tested: Vitest that is not installed or is below version 5, because the repository has Vitest 5. A static test shows that only `dist/cli/vitest-runner.js` imports `vitest`, and only with `import()`.

## Unit 06.4: Text and JSON reports

**Why here:** reports need the decision result.

- `text.ts`: RP-5 layout, `DID NOT RUN` blocks, the kept failure, the summary, name order by UTF-16 code units.
- `json.ts`: the specification shape, the seed and `bigint` inputs as exact digits from decimal strings, mode 0600, a temporary file and a rename. RP-8 path rules before any law runs.
- Add the JSON assertions that other plans send here.

**Tests:** `rp-text`, `rp-input`, `rp-json`, `rp-json-path`. `test/unit-cli-text.test.ts`, `test/unit-cli-json.test.ts`. The directory that is not writable needs a user that is not root.

**Observability and rollback:** the summary says `Incomplete` for code 2.

**Acceptance:** RP-5 to RP-8 tests pass, and the deferred criteria of this unit pass.

### Result (2026-12-10)

- `src/cli/text.ts`: the RP-5 report. `PASSED` and `FAILED` blocks (the `FAILED` block is `failureBlock` of `src/report.ts`), `DID NOT RUN` blocks with the cause and a kept failure (`failure before the stop`), and the summary: `No failure was found` for code 0, `Incomplete: other laws can be missing` for code 2. A `started` record has the cause that the test process ended, or that the time limit was reached. `src/report.ts` now exports `failureBody` and `runs`, and the replay line repeats `--runner` when the developer gave it.
- Standard error: each cause is escaped, and its further lines are indented. A relayed runner error follows as the runner gave it.
- `src/cli/json.ts`: `jsonReport` writes the fields in the order of the specification. The seed and every number of an input keep their digits through `JSON.rawJSON` and the source text of `JSON.parse` (Node.js 22 and later). `writeJson` writes a temporary file with mode 0600 and renames it. `clearJsonPath` checks the directory (exists, writable), keeps a symbolic link, a directory and any file that is not a JSON object with exactly the keys `spec` and `laws`, and removes a lexlegis report.
- If the JSON write fails after the laws ran, the code is 2 and the text report says `Exit 2`.
- Tests: `test/cli/rp-text.node.test.ts` (2), `test/cli/rp-input.node.test.ts` (2), `test/cli/rp-json.*.test.ts` (1 each), `test/cli/rp-json-path.*.test.ts` (2 each), `test/unit-cli-text.test.ts` (2), `test/unit-cli-json.test.ts` (2). The directory that is not writable works because `scripts/node.sh` runs as a user that is not root.
- Deferred assertions added here: the JSON entries of the five conformance cases of plan 03 (`test/ex-rejections`, `ex-errors`, `ex-vacuous-actions`, `ex-vacuous-checks`), no JSON file for LA-12 and RS-2, and RP-6 for the text report and the JSON file.

## Unit 06.5: Selection with `--law`

**Why here:** a wrong filter gives a false pass, so build it on tested reports.

- The filter step in `src/lawtest.ts`: `filtered`, no factory call, no skip. An unknown name lists the known names.

**Tests:** `rp-select`, and the deferred `--law` assertions of plans 04 and 05.

**Observability and rollback:** the cause lists known names.

**Acceptance:** RP-9 tests pass.

### Result (2026-12-10)

- `src/lawtest.ts`: with a report directory and a `LEXLEGIS_LAW` that is not empty and not the law name, `lawTest` writes `filtered` after `started` and returns. It calls no factory for a run and no hook, and the test passes.
- `decide.ts`: with `--law`, the selected records are those with that name. No such record gives code 2, and the cause lists the known names.
- Tests: `test/cli/rp-select.*.test.ts` (1 each), and RS-3 with `--law` in `test/rs-replay.*.test.ts`. Duplicate names with `--law` are in `rp-duplicate`.
- Not built here: the HK-1 `--law` assertion of plan 04 (unit 04.4, step 12).

## Unit 06.6: Time limit and interrupts

**Why last:** stopping the runner is the riskiest process code. It builds on a working command.

- `--timeout=<seconds>`, 600 by default, `0` for no limit. At the limit, or on `SIGINT` or `SIGTERM`, stop the runner as 06.0 found, keep the records, report each `started` law, exit 2, write no JSON file, remove the directory.

**Tests:** `rp-timeout`, the signal rows of `rp-usage`, and the hang rows of `test/ex-outside.*.test.ts`.

**Observability and rollback:** the text report says that the time limit was reached.

**Acceptance:** RP-13 and RP-10 tests pass under each runner, and no test process remains.

### Result (2026-12-10)

- `src/cli/command.ts`: a timer for `--timeout` (capped at 2^31 - 1 milliseconds, about 24 days), and handlers for `SIGINT` and `SIGTERM`. Each aborts the driver. node:test stops through the `signal` of `run()`. Vitest stops with `cancelCurrentRun()` and then `close()`, as 06.0 found. After a stop, the command reads the records, reports each `started` law with the cause, adds the cause `the command was interrupted` or `the time limit of <n> seconds was reached`, exits with 2, writes no JSON file and removes the report directory. After a stop, the node:test driver drops the failure that `run()` reports for the aborted file.
- Tests: `test/cli/rp-timeout.*.test.ts` (2 each: a hang stopped after 2 seconds with the failure of an earlier law kept, and no test process left; the limit covers two laws of 2 seconds; `--timeout=0` and a law of 3 seconds), the signal rows of `test/cli/rp-usage.*.test.ts` (`SIGINT` and `SIGTERM` during a hang: code 2, no JSON file, no process with the run's `OUT` left, an empty `TMPDIR`), and the hang row of `test/ex-outside.*.test.ts`.
- Commands of the batch (in Docker, `NODE_CPUS=4`):
  - Node.js 24: `npm run typecheck`, `npm run lint` and `npm run build` pass. `npm test`: 279 tests, 274 pass, 5 skipped (tests for the other runner), 0 fail. `npm run test:vitest`: 2 of 2 pass.
  - Node.js 22 and 26: `npm test`: 279 tests, 274 pass, 5 skipped, 0 fail. `npm run test:vitest`: 2 of 2 pass.
  - `npm audit --omit=dev --audit-level=low`: 0 vulnerabilities. `npm audit --audit-level=high`: exit 0, with 2 moderate findings in development dependencies (`minimatch` through `@stryker-mutator/core`).
  - Found: two of these runs at the same time break each other, because `pretest` removes and rebuilds `dist/`. Run them one after another.
- Mutation was not run. `stryker.config.json` lists `src/cli/args.ts`, `discover.ts`, `decide.ts`, `text.ts` and `json.ts`.

## Deferred assertions

In this plan, `*` in a file name stands for `node` and `vitest`.

| Assertion | Added in | Test file |
| --- | --- | --- |
| RP-1: the record of each law links to the test that the runner reported | 06.2, 06.3 (done) | `test/cli/rp-command.*.test.ts` |
| RP-6: the text report and the JSON file show the same encoding as the record. The JSON file is valid JSON with `\udXXX` for a lone surrogate. A `U+001B` in a hook error reaches neither stream of the command | 06.4 (done) | `test/cli/rp-input.node.test.ts`, `test/cli/rp-json.*.test.ts` |
| HK-5 with RP-1: a stop file that a hook failure of another law wrote, in the same file or another file | 04.4 (done) | `test/hk-failure.*.test.ts` |

## Story and test file table

`*` in a file name stands for `node` and `vitest`: one file for each runner.

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| RP-1 | `test/rp-plain-runner.node.test.ts`, `test/rp-plain-runner.vitest.test.ts` | 06.1 | 06.2 |
| RP-2 | `test/cli/rp-command.node.test.ts`, `test/cli/rp-command.vitest.test.ts`. Wallet criteria in `test/conformance/wallet.*.test.ts` (plan 09) | 06.2, 06.3 | 09.1 |
| RP-3 | `test/cli/rp-did-not-run.node.test.ts`, `test/cli/rp-did-not-run.vitest.test.ts` | 06.2, 06.3, 06.4 | 06.6 |
| RP-4 | `test/cli/rp-duplicate.node.test.ts`, `test/cli/rp-duplicate.vitest.test.ts` | 06.2, 06.3 | 06.5 |
| RP-5 | `test/cli/rp-text.node.test.ts` | 06.4 | 06.4 |
| RP-6 | `test/cli/rp-input.node.test.ts`, and the plain runner rows of `test/rp-plain-runner.*.test.ts` | 06.1, 06.4 | 06.4 |
| RP-7 | `test/cli/rp-json.node.test.ts`, `test/cli/rp-json.vitest.test.ts` | 06.4 | 06.4 |
| RP-8 | `test/cli/rp-json-path.node.test.ts`, `test/cli/rp-json-path.vitest.test.ts` | 06.4 | 06.4 |
| RP-9 | `test/cli/rp-select.node.test.ts`, `test/cli/rp-select.vitest.test.ts` | 06.5 | 06.5 |
| RP-10 | `test/cli/rp-usage.node.test.ts`, `test/cli/rp-usage.vitest.test.ts` | 06.2, 06.6 | 06.6 |
| RP-13 | `test/cli/rp-timeout.node.test.ts`, `test/cli/rp-timeout.vitest.test.ts` | 06.6 | 06.6 |

## Conformance cases owned

| Case | Story | Test file |
| --- | --- | --- |
| No laws | RP-3 | `test/cli/rp-did-not-run.node.test.ts`, `test/cli/rp-did-not-run.vitest.test.ts` |
| Partial run | RP-3 | `test/cli/rp-did-not-run.node.test.ts`, `test/cli/rp-did-not-run.vitest.test.ts` |
| Other file | RP-8 | `test/cli/rp-json-path.node.test.ts`, `test/cli/rp-json-path.vitest.test.ts` |
| Selected law | RP-9 | `test/cli/rp-select.node.test.ts`, `test/cli/rp-select.vitest.test.ts` |

The Wallet case is in plan 09.

## Security review

The command runs developer code with the trust of the runner. Options pass to children only as environment values and arguments, never through a shell. The report directory has mode 0700 and records 0600. Record file names are random, never law names. The command reads only the `.json` files of its own directory, and a record that names a test the runner did not report gives exit 2. RP-8 removes only a regular file that is a lexlegis report, keeps symbolic links and other files, and writes the JSON file (0600) with a rename. Text from laws is escaped. Relayed runner errors and application output stay raw, and the report guide says so. Reports can hold secrets.

## Compatibility and rollout

New command with no users. `spec` is `"0.1"`. The command and the library come from one package version. Records are internal.

## Open items for the owner

1. Accept the RP-6 mapping (PRD open item 6), with the depth limit of 10.
2. Results of 06.0 for PRD open items 7, 9 and 10 can change RP-3 rows. The owner changes the PRD if so.
3. Vitest 5 reporter and `startVitest` details are not a documented stable API. A Vitest change can break the driver. CI pins the Vitest version of `package-lock.json`.

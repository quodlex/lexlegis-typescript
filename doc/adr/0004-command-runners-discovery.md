# ADR: The lexlegis command, the two test runners and law discovery

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

The package supports node:test and Vitest as equals ([ADR 0001](0001-public-api.md)). Neither runner gives the [exit codes](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#exit-codes) of the specification: each returns 1 for a failed test, a file that does not load and a crash. Neither writes a lexlegis report or sees duplicate law names across files.

Trials on 2026-12-10 with Node.js 24.22 and Vitest 5.1.2 showed:

- `run()` from `node:test`, with `isolation: 'process'`, gives an event stream. A passed test is `test:pass`. A skipped test is `test:pass` with `skip` set, and a todo test with `todo` set. A file with a syntax error gives one `test:fail` for the file.
- Under `run()`, a file whose test calls `process.exit(0)` gives `test:pass` for the file and no event for the test. The stream alone cannot see that the law did not finish.
- `startVitest` from `vitest/node` with a reporter that has `onTestRunEnd` gives each module with its state and errors, and each test with the state `passed`, `failed` or `skipped`. A file that throws when it loads is a failed module with no test. `test.skip`, `ctx.skip()`, `test.todo` and the other tests of a file with `test.only` are `skipped`. Vitest fails a test that calls `process.exit`.
- In both runners, the test process sees the environment that the command passes.
- In a node:test test, `t.filePath` is the absolute path of the test file. In a Vitest test, `ctx.task.file.filepath` is.
- A Vitest test with a timeout of 0 has no time limit. A test of 6 seconds passed. The default limit is 5 seconds.
- `npx` and `npm exec` keep exit code 2 of a package bin.

## Decision

### Discovery

Laws are in test files under `laws/` at the project root, at any depth, with a name that ends in `.test.ts`, `.test.mts`, `.test.cts`, `.test.js`, `.test.mjs` or `.test.cjs`. Each law has one `lawTest` call. The runner finds the files. The library keeps no registry.

### Command

The package has the bin `lexlegis`. The developer runs `npx lexlegis` from the project root.

| Option | Meaning |
| --- | --- |
| `--json=<file>` | As the specification says |
| `--law=<name>` | As the specification says |
| `--runner=node` or `--runner=vitest` | The test runner. Without it: `vitest` if `package.json` in the current directory lists `vitest` in `dependencies` or `devDependencies`, and `node` if not |

`--help`, an unknown option, a repeated option, an empty value, another runner name or another argument gives exit code 2.

- With node:test, the command calls `run()` with the law files, `isolation: 'process'` and `concurrency: 1`. One file runs at a time, so that two files do not use one database at the same time.
- With Vitest, the command calls `createVitest('test')` with the project configuration, and replaces `include` with the law files (each path with its glob characters escaped), `dir` with the current directory, `includeSource` with an empty list, `watch` with `false`, `fileParallelism` with `false` and the reporters with its own. So a setting of the project cannot add a file that is not a law or remove a law file.
- Under Vitest, `lawTest` registers its test with a timeout of 0.

### Records

The command creates a temporary directory and passes it in `LEXLEGIS_REPORT_DIR`. It passes the `--law` value in `LEXLEGIS_LAW`, and removes an inherited value of both. These two variables are internal. `lawTest` reads `LEXLEGIS_LAW` only when `LEXLEGIS_REPORT_DIR` is set.

With the directory set, each `lawTest`, when its test runs:

1. Creates one record file in the directory with a random name, and writes the law name, the test file path, and the state `started`.
2. Checks the `--law` filter, then the stop file, then the seed. It adds the seed to the record before it calls the factory.
3. At the end, replaces the file with the final record by a rename: `passed`, `failed`, `filtered` or `did not run`. A configuration error gives `did not run`.

A law that `--law` does not select writes `filtered` and passes. It does not skip, so that the command still sees its name.

After a hook failure, `lawTest` creates a stop file in the directory with `fs.linkSync`, so that the first writer wins. A later `lawTest` that finds it does not start and records `did not run`.

The command links a record to a test by the test file path and the test name. It reads only the files of its own directory. The JSON file has mode 0600.

### Exit code

The command exits with 2 if any of these is true. Otherwise it exits with 1 if a law failed, and with 0 if not.

- No law file exists, no record of a selected law exists, or `--law` matches no law.
- Two records have the same law name.
- A record is `started` or `did not run`.
- A record cannot be read, or names a test that the runner did not report.
- The runner reports a skipped or todo test under `laws/`.
- A file under `laws/` fails to load, or the runner reports an error outside a test.
- A test failed, and no failed law record explains it.
- A test under `laws/` passed and has no record. It is not a law.
- The runner cannot start.
- The command is interrupted.

### Code layout

- `src/` holds the core. `src/runners/node.ts` and `src/runners/vitest.ts` hold `lawTest`. `src/record.ts` holds the record types that the core, the runners and the command share.
- `src/cli/` holds the command. `src/cli/main.ts` only calls a function that takes arguments, writers and the environment and returns the exit code. The command imports `vitest/node` only when Vitest is the runner.

## Consequences

- Plain `node --test` and `vitest run` give their own exit codes, do not detect duplicate law names, write no JSON and do not stop other laws after a hook failure. CI must use the command. The specification allows all of these as documented limits ([Language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits)). The library must document them and their effect on the exit code.
- A law file that no runner loads, for example because the name does not end in `.test.ts`, is invisible. Approval of changes to `laws/` is the only guard.
- Each skipped test under `laws/`, also one that is not a law, gives exit code 2. Each test under `laws/` that is not a law also gives exit code 2.
- A Vitest configuration can change how laws run, for example with a setup file or `bail`. The command keeps the configuration, so that aliases and plugins work. A law that does not run because of it leaves no final record, and the command exits with 2.
- If `npx` cannot find or start the command, it exits with 1 and not 2. The specification allows this as a documented limit.

## Amendment (2026-12-10)

The PRDs and trials of 2026-12-10 found gaps in this decision. These rules now apply.

### Trials

- With `NODE_OPTIONS=--test-name-pattern=...`, `--test-skip-pattern=...` or `--test-only`, the children that `run()` starts obey the filter. A test that the filter removes gives no event at all, not a skip event.
- A CommonJS law file (`.test.cjs`) can `require` the package and run under node:test.
- `npm view lexlegis` gave 404: no package has that name. `npx --no lexlegis` does not download a package. It exits with 1 when the bin is not installed, and keeps exit code 2 of an installed bin.

### More exit code 2 cases

The command also exits with 2 if any of these is true:

- A law file that the command found has no record and no test that the runner reported. Examples are a file with no `lawTest` call, a file that a Vitest `exclude` setting removes and a file that ends the process at the top level.
- `NODE_OPTIONS` holds `--test-name-pattern`, `--test-skip-pattern`, `--test-only` or `--test-shard`. The command checks this before the runner starts.
- The Vitest configuration has `projects`. Version 0.1 does not support it.
- The runner is detected, and `package.json` in the current directory is not valid JSON.
- The time limit of [ADR 0005](0005-time-limit.md) is reached.

### Hook failures

- The law whose hook failed records `did not run`, with the hook failure as the cause. If the law found a failure before the hook failed, the record keeps it, and the text report shows it with its seed.
- The stop file holds the name of that law. A later law that does not start records `did not run`, and its cause names that law.

### Command line

- The documentation and the example CI files show `npx --no lexlegis`, so that npx never downloads a package with that name.
- The command accepts only the form `--option=value`.

### Platforms

Version 0.1 supports Linux and macOS. CI tests Linux. Windows is not supported, because file modes and signals behave differently there.

## Amendment 2 (2026-12-10)

The trials of plan units 02.0, 03.0, 04.0 and 06.0 changed these points:

- A `.test.cts` file with type syntax does not load under Vitest 5.1.2: Vite parses it as JavaScript. So that both runners find the same laws, law files end in `.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs`. A `.test.cts` file is not a law file.
- The test name of a law is its own name, without the titles of `describe` blocks around it. The command links a record by this name and the file path.
- Vitest keeps one assertion count for tests that run at the same time. The command sets `sequence.concurrent` to `false`. The guide says that a law must not run in a `test.concurrent` block or next to concurrent tests under plain `vitest run`.
- The TAP reporter of node:test drops the `cause` of an error. The failure message that `lawTest` gives the runner holds the messages of the `cause` chain itself, so no reporter can lose them.
- Under Vitest, output that a test writes with `process.stdout.write` reaches the standard output of the command. The command cannot stop this. The JSON file is not affected. The guide documents it.
- Vitest installs its own SIGINT handler, which exits with 130. The command replaces it, so that an interrupt gives exit code 2. To stop Vitest, the command calls `cancelCurrentRun()` before `close()`.

## Amendment 3 (2026-12-10)

A trial on 2026-12-10 with npm 10.9.8 and 11.19.1 showed that `npx --no lexlegis --runner=node --json=x.json` passes only `x.json` to the command: npm reads the options after `--no` as its own. `npx --no -- lexlegis <options>`, plain `npx lexlegis <options>`, `npm exec --no -- lexlegis <options>` and `node_modules/.bin/lexlegis <options>` pass every option.

The documentation, the example CI files and the replay line of the text report show `npx --no -- lexlegis <options>`. `--no` stops npx from downloading a package, and `--` ends the options of npm. This replaces the form `npx --no lexlegis` of the first amendment.

## Amendment 4 (2026-12-10)

A runner can fail to stop after the first SIGINT or SIGTERM, for example when Vitest's `close()` waits for a stuck worker. The first signal stops the run as before and gives exit code 2 with a report. A second signal removes the temporary report directory and ends the command at once with exit code 2, without a report. A test process that the runner started can then remain. The developer chose to stop waiting for it. A repeat within 500 milliseconds of the first signal counts as the same signal, because npx forwards the Ctrl-C that the terminal also sends to the command.

On a second signal, `runCommand` writes one line to standard error and returns 2 without waiting for the runner, and `main` exits once the streams flush. `main` passes the process events to `runCommand` as an argument, so a unit test adds no listener to its own process.

## Amendment 5 (2026-12-10)

`lawTest` from `@quodlex/lexlegis/vitest` registers each law with `retry: 0`, which overrides a `retry` in the Vitest configuration. A retry draws a new seed, so a law that fails can pass on the retry and hide a real failure. Property-based testing tools treat a found counterexample as a real failure, not as a flaky test, and the library already repeats a failing run itself (ADR 0003). Under the command, a `retry` setting no longer gives exit code 2 with a duplicate-record cause: a failing law gives 1. This replaces the `retry` case of the reporting PRD.

For the same kind of reason, each law is registered with `concurrent: false`, which overrides `describe.concurrent` and `sequence.concurrent`. Vitest counts `expect` calls for the whole worker, so a law that runs at the same time as another law would count that law's `expect` calls as its own verification and could pass while vacuous (EX-10). Vitest's documentation requires the test context's `expect` for assertion counts in concurrent tests, but a law's `check` uses the imported `expect`. Law runs are also stateful, so running them one at a time is the safe default.

## Amendment 6 (2026-12-10)

The RP-6 encoding of an input shows at most the first 100 entries of an array, then the string `"[<n> more]"` with the count of the rest. An array had a depth limit but no length limit, so a long or sparse array, such as `new Array(2 ** 31)`, could make the report huge or hang the run. 100 is the default `maxArrayLength` of Node.js `util.inspect`, the common limit for a readable dump of a value. An object shows at most its first 100 keys, then the key `"[more]"` with the string `"[<n> more]"`. A value that holds the same part many times was expanded each time, so one input could hold 100^10 entries. So one input encodes at most 10 000 values in all, and each value after them is the string `"[more]"`. This adds a row to the RP-6 table of the reporting PRD.

## Amendment 7 (2026-12-10)

The command follows a linked folder under `laws/` and finds the law files in it. Node.js `readdirSync` with `recursive` does not enter a linked folder, so the laws in it were left out with no message, and the command could exit with 0 although laws did not run. Vitest's file search (tinyglobby) and Jest follow linked folders by default. A folder that a link loop or a second link reaches again is read once. A broken link with the name of a law file gives exit code 2 with the file name. A broken link with any other name is not read.

## Amendment 8 (2026-12-11)

The command checks the `--json` path before any law runs (RP-8), but a law or the application can write a file at that path while the laws run. A rename would replace that file. So the command writes the report to a temporary file and makes a hard link at the path, which fails if the path is taken, then removes the temporary file. This is the usual way to publish a file without replacing one (as lock files and `lawTest`'s stop file do). If the path is taken, the file stays, no report is written and the exit code is 2. A file system without hard links gives "cannot write" and exit code 2.

The command also escapes a line break in a cause that names a path (RP-6), such as a `--json` path or a law file name.

# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

The first version, planned as 0.1.0, follows version 0.1 of the specification, which is a draft. A later change of the draws or of the shrinking passes changes what a seed gives, so a seed of one version can give other steps in another version.

- Under Vitest, the command finds law files whose path holds glob characters such as `(group)`, ignores the `dir` and `includeSource` settings of the project, and so runs exactly the law files (ADR 0004).
- Under node:test, an error that a timer throws after a law's test ended now gives exit code 2, also when another law in the same file failed.
- A law, hook or factory that throws a value on which `instanceof` throws, such as a revoked Proxy, now gives an `error` failure instead of a crash of the library.
- The command escapes a line break in a test name, law file name or `--json` path on standard error (RP-6).
- `--json` no longer replaces a file that appeared at the path while the laws ran. The file stays and the exit code is 2 (ADR 0004 amendment 8).
- The replay line and every example run the command as `npx --no -- lexlegis` (ADR 0004 amendment 3). Without `--`, npm reads `--law`, `--runner` and `--json` as its own options.
- New `README.md` with the wallet example under each runner, and new guides `doc/guide/install.md` (from an empty project to a first result) and `doc/guide/report.md` (the command, the text report, the JSON file, exit codes and limits).
- Under the command, a hook failure now stops the laws that start later, in the same file or in another file. Each of them records `did not run` and names the law with the hook failure. A stop file that cannot be created is a record error.
- The command gives each node:test test the law file of its own `run()` call. It no longer depends on the order of the runner events, which Node.js does not document.
- New guides: `doc/guide/reset.md` (hooks, hook failures, what a reset does not undo, and the limits), `doc/guide/database.md` (the `pg` adapter, its escapes and its limits, also the Drizzle `db.transaction()` limit) and `doc/guide/law-protection.md` (protect `laws/` with code owners and a required law job).
- New example files for law protection: `doc/guide/protection/CODEOWNERS`, `doc/guide/protection/laws-node.yml` and `doc/guide/protection/laws-vitest.yml`. The workflows run `npx --no -- lexlegis`, because npm otherwise reads `--runner` and `--json` as its own options.
- New command `lexlegis` (`npx --no -- lexlegis`). It finds the law files under `laws/`, runs them under node:test or Vitest (`--runner=node|vitest`, or Vitest when `package.json` lists it), and exits with 0 when each law passed, 1 when a law failed and 2 when laws did not run. Each cause of exit code 2 is named on standard error.
- The command prints a text report: each law in name order with its seed and runs, the failure with numbered steps and a replay line, and a summary. After exit code 2 the report shows `DID NOT RUN` blocks, keeps an earlier failure and says `Incomplete`.
- `--json=<file>` writes the JSON report of the specification with mode 0600. Seeds and integer inputs keep their exact digits. The command removes an old lexlegis report at the path and keeps any other file.
- `--law=<name>` runs one law. Other laws pass their test without a run and are not in the report.
- `--timeout=<seconds>` limits the run of the command, 600 seconds by default, `0` for no limit. At the limit, and on `SIGINT` or `SIGTERM`, the command stops the runner and exits with 2.
- The command refuses a test filter in `NODE_OPTIONS`, a Vitest configuration with `projects`, and a `package.json` that is not valid JSON when it chooses the runner. Options are accepted only in the form `--option=value`.
- `LEXLEGIS_SEED` accepts ASCII digits only, from 0 to 9223372036854775807, with leading zeros. Any other value, also an empty one, is a configuration error that names the variable and the accepted form, and no law runs.
- A failure is repeated once before shrinking. If it does not repeat, the law reports the original steps, and the message ends with `the failure did not repeat, so these are the original steps`.
- New shrinking passes with fixed rules: blocks of halving sizes, a value pass with bisection and code point blocks for strings, and a pair pass that lowers two integers towards their own targets. Distances and their sum use `bigint`. This changes what a seed gives.
- The error type of a failure follows the `cause` chain only inside an `Error`, names a thrown `null` as `object`, and uses `<unreadable>` when reading the error throws.
- `runs` counts the search runs, the repeat and each candidate that started. An identical candidate does not run again. Shrinking starts at most 1000 candidate runs.
- A hook failure or a configuration error during the repeat or shrinking stops shrinking, and the output and the record keep the best failure so far.
- New guide: `doc/guide/replay.md`.
- The core entry point `@quodlex/lexlegis` exports only `Law`, `action`, `Action` (type), `C`, `Gen` and `InputGen` (type), as ADR 0001 says.
- Every wrong declaration gives a configuration error whose message starts with `lexlegis: configuration error:` and names the law, the action, the input or the method: wrong factory results, missing or wrong methods, limits and `rejections()` of the wrong form, wrong arguments of `action`, `when` and `Gen`, a condition that does not return `true` or `false`, a computed list that does not return an array, a `c.verify` argument that is not `true` or `false`, and declarations that change between runs.
- Law names follow the rule of LA-7: only a final `Law` is removed, `_` stays, and a `$` or a letter outside ASCII is a configuration error.
- `lawTest` names the right entry point when a law file imports the entry point of the other runner.
- Under Vitest, `lawTest` registers its test with no time limit, and `expect` calls in a check count as verifications.
- `Gen.choice` copies a fixed list. `Gen.int(-0, ...)` never gives `-0`.
- Conditions are evaluated before computed lists, and errors name their source: `condition "<action>"`, `choice "<action>"`, `action "<action>"`, `setup`, `actions` or `check`.
- A thrown value of any type gives a message: `<class>: <message>` for an `Error`, `<type>: <text>` for any other value, or `(value cannot be shown)`.
- A thrown `AssertionError` in a check is a failed verification. Any other thrown value in a check is reason `error`.
- A vacuous law names each action that was never available, never selected or always rejected, says what to do, and says when no check verified anything.
- New guides: `doc/guide/laws.md` and `doc/guide/execution.md`.
- A failed law fails its test with the failure block: name, reason, seed, runs, the message, numbered steps with `(rejected)`, and the replay line `LEXLEGIS_SEED=<seed> npx --no -- lexlegis --law=<name>`. Each line of a message is indented.
- Each input value is encoded before the call, so a call that changes its argument does not change the report. `bigint` values keep their exact digits. Values that JSON cannot hold are shown as `"undefined"`, `"NaN"`, `"[object Date]"`, `"[function]"`, `"[cycle]"`, `"[deep]"` and similar. No `toJSON` or `toString` of an input is called.
- Control and format characters and lone surrogates in the text that `lawTest` gives the runner are escaped as `\xHH` or `\uHHHH`.
- A hook that throws or rejects with any value stops the law. The message names the law, the hook and the run number for each failed hook, adds a configuration error of the same run, and shows the failure that the run found before the hook failed, or the seed.
- New optional entry point `@quodlex/lexlegis/pg` for `pg` and PostgreSQL (ADR 0006). `begin(client)` takes a new `pg.Client` and starts one outer transaction. `tx.pool` is a pool-shaped handle for the application, and `tx.rollback()` restores the rows after each run. `pg` is not a dependency of the package.
- With the handle, application transactions on a lease become savepoints, every other statement runs inside its own savepoint so that a failed statement does not stop the run, and statements run one at a time on one connection. Isolation levels, read-only transactions, control statements through `pool.query`, callbacks and cursors return an error that starts with `lexlegis/pg:`.
- The adapter detects a run that ended the outer transaction or lost its connection. Every later call and `rollback` then reject, and the message says that rows can remain in the database.

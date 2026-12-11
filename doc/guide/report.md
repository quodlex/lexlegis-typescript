# The command, reports and exit codes

**A report can hold secrets or personal data.** Messages, inputs and causes appear in the terminal, in CI (continuous integration) logs and in the JSON file. Use test data only. Do not publish a report as a public CI artifact.

## The command

Install the package as a development dependency ([`install.md`](install.md)). Then run the command at the project root:

```text
npx --no -- lexlegis [--json=<file>] [--law=<name>] [--runner=node|vitest] [--timeout=<seconds>]
```

- `--no` stops `npx` from downloading a package from the registry. If the package is not installed, `npx` exits with 1 and no lexlegis code runs.
- `--` ends the options of npm. Without it, npm reads `--json`, `--law` and `--runner` as its own options and does not pass them to the command.
- `npm exec --no -- lexlegis` and `node_modules/.bin/lexlegis` work the same way.

The command finds the law files under `laws/` ([`laws.md`](laws.md#where-laws-live)), runs them under node:test or Vitest, and reads what each law recorded. It runs one law file at a time, with the same trust as the runner.

| Option | Meaning |
| --- | --- |
| `--json=<file>` | Also write the JSON report to this file |
| `--law=<name>` | Run only the law with this name. The report and the exit code cover only that law |
| `--runner=node` or `--runner=vitest` | The runner. Without it, see "Runner choice" below |
| `--timeout=<seconds>` | The time limit of the whole run. The default is 600. `0` means no limit |

The command accepts only the form `--option=value`. `--help`, an unknown or repeated option, an empty value, a value after a space, a runner other than `node` or `vitest`, a `--timeout` that is not a whole number of 0 or more, and any other argument are usage errors. The exit code is then 2, the usage appears on standard error, no law runs and no file changes.

Set `LEXLEGIS_SEED` to replay a failure ([`replay.md`](replay.md)). The command passes the value to the laws unchanged.

### Runner choice

- With `--runner`, the command uses that runner.
- Without it, the command uses Vitest if `package.json` in the current directory lists `vitest` in `dependencies` or `devDependencies`. Otherwise it uses node:test.
- Without `--runner`, a `package.json` that is not valid JSON gives exit code 2.
- The command loads Vitest only when Vitest is the runner. Vitest 5 or later is needed.

Under node:test, the command calls `run()` of `node:test` with `isolation: 'process'` and `concurrency: 1`. Under Vitest, it keeps your Vitest configuration (aliases, plugins and setup files), but replaces the test files with the law files, turns off watch mode, file parallelism and concurrent tests, and uses its own reporter. Your own reporters do not run. The command does not support the Vitest `projects` setting: a configuration with `projects` gives exit code 2.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Each selected law passed |
| 1 | Each selected law ran, and one or more failed |
| 2 | Laws did not run, in full or in part |

Code 2 wins over code 1. Standard error names each cause. Some causes of code 2:

- No `laws/` directory, or no law file in it.
- An unknown `--law` name. The cause lists the known names.
- Two laws with one name ([`laws.md`](laws.md#law-names)).
- A configuration error, also an invalid `LEXLEGIS_SEED`.
- A hook failure ([`reset.md`](reset.md#when-a-hook-fails)). Later laws do not run.
- A law file that fails to load, or that gives no law test.
- A skipped or todo test under `laws/`, also one that is not a law, and a test under `laws/` that is not a law.
- A failed test that no failed law explains, for example a failed `expect.soft`.
- A test process that ends during a law, for example after `process.exit()` under node:test or a kill.
- An error outside a law test, such as a throw in a timer.
- A test filter in `NODE_OPTIONS` (`--test-name-pattern`, `--test-skip-pattern`, `--test-only` or `--test-shard`).
- A Vitest setting that stops laws: `bail`, a setup file that throws, an `exclude` that removes a law file, or `projects`.
- The time limit, `SIGINT` or `SIGTERM`.
- A `--json` path that the command must not replace, or a JSON file that it cannot write.

A file that fails to load, a skipped test or an unexplained failure under `laws/` gives code 2 also with `--law`.

## The text report

The report goes to standard output. It lists the selected laws in name order. Causes, usage and relayed runner errors go to standard error. The report has no colour. This is the report of the faulty wallet of [`install.md`](install.md) with `LEXLEGIS_SEED=48213`:

```text
FAILED balance_never_negative (check), seed 48213, 162 runs
  balance is -1
  1. withdraw(amount: 40)
  2. withdraw(amount: 61)
  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative

1 law: 0 passed, 1 failed. Exit 1.
```

- A passed law shows only its name, `PASSED`, the seed and the number of runs.
- A failed law shows the reason (`check`, `error` or `vacuous`), the seed, the runs, the message, the numbered steps and the replay line. A rejected step has the mark `(rejected)`. A failure with no step says `no step ran`.
- The replay line repeats `--runner` if you gave it.
- `runs` counts the runs that the search and shrinking started, also the repeat of the failure.
- When each law passed, the summary says `No failure was found`. A pass is not proof. It means only that the search found no failure.
- With exit code 2, a law that did not run has the label `DID NOT RUN` and its cause. If it found a failure before it stopped, `failure before the stop` follows with that failure and its replay line. The summary says `Incomplete: other laws can be missing`, because a law that the runner never reached has no record.
- A usage error or a rejected `--json` path gives no report, because no law ran.

The output of your application (`console.log` and writes to the process streams) does not appear on standard output, so it cannot mix with the report. Under Vitest, a direct write to `process.stdout` or `process.stderr` in a test can still reach the streams of the command.

## The JSON file

With `--json=<file>` and exit code 0 or 1, the command also writes the report in the [shape of the specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#report). The same run as above gives:

```json
{
  "spec": "0.1",
  "laws": [
    {
      "name": "balance_never_negative",
      "status": "failed",
      "reason": "check",
      "message": "balance is -1",
      "seed": 48213,
      "runs": 162,
      "steps": [
        {
          "action": "withdraw",
          "input": {
            "amount": 40
          },
          "rejected": false
        },
        {
          "action": "withdraw",
          "input": {
            "amount": 61
          },
          "rejected": false
        }
      ]
    }
  ]
}
```

- `status` is `passed` or `failed`. A passed law has no `reason`, `message` or `steps`.
- `steps` is `[]` if no step ran. `input` is `{}` for an action with no input.
- With exit code 2 there is no JSON file.
- Before any law runs, the command removes an earlier lexlegis report at the path. Any other file, a directory or a symbolic link stays. No law runs then, and the code is 2. The parent directory must exist and be writable.
- The command writes a temporary file and renames it, so no partial file remains. Only the owner of the file can read it (mode 0600).

### Large integers

A seed or an integer input can be larger than 2^53. The file holds the exact digits, for example `"seed": 9223372036854775807`. A plain `JSON.parse` in JavaScript turns such a number into a floating point number and loses digits. To read the exact digits in Node.js 22 or later, give `JSON.parse` a reviver that reads the source text of each number:

```js
const report = JSON.parse(text, (key, value, context) =>
  typeof value === 'number' && !Number.isSafeInteger(value) && /^-?[0-9]+$/.test(context.source) ? BigInt(context.source) : value,
);
```

`report.laws[0].seed` is then a `bigint` when the seed is larger than 2^53, and a `number` otherwise. Copy a seed for `LEXLEGIS_SEED` from the text report or as text, never through a `number`.

## Input values and escaping

The library encodes each input before it calls the action, so an action that changes its input does not change the report. The text report, the JSON file and the failure text under a plain runner use this mapping:

| JavaScript value | In the report |
| --- | --- |
| `null`, a boolean, a string, a finite number | The same JSON value. `-0` is `0` |
| `bigint` | The exact integer |
| An array, or an object whose prototype is `Object.prototype` or `null` | A JSON array or object, with the same mapping for each entry. An object has its own enumerable string keys in their order |
| `undefined`, `NaN`, `Infinity`, `-Infinity` | The string `"undefined"`, `"NaN"`, `"Infinity"` or `"-Infinity"` |
| Any other object, such as a class instance, a `Date` or a `Map` | The string `"[object <constructor name>]"` |
| A function, a symbol | The string `"[function]"` or `"[symbol]"` |
| A value seen again inside itself, or nested deeper than 10 levels | The string `"[cycle]"` or `"[deep]"` |
| The entries of an array after the first 100 | One string `"[<n> more]"`, with the count of those entries |
| The keys of an object after the first 100 | One key `"[more]"` with the string `"[<n> more]"` |
| Each value after the first 10 000 values of one input | The string `"[more]"` |
| A value whose encoding throws, for example a getter that throws | The string `"[unreadable]"` |

The library calls no `toJSON` or `toString` method of an input. Give an action a plain value, such as an identifier, if you need to read it in the report.

In the text that lexlegis formats, a control or format character and a lone surrogate are escaped in the JavaScript form, such as `\x1b` or `‮`. Each line of a message has the indent of its block, so it cannot pass as a report line. These stay raw: a runner error that the command relays on standard error, a `cause` that a runner prints itself, and what your application or the runner writes. They can hold terminal control sequences.

## Plain runners

`node --test` and `vitest run` also run laws. A failed law fails its test with the failure block and the replay line, but:

- They give their own exit codes. A failed law, a file that does not load and a crash all give 1. A skipped law can give 0.
- They do not detect two laws with one name.
- They write no JSON file.
- They do not stop other laws after a hook failure.
- They have no time limit for a law. A law that hangs can hang until the time limit of the CI job. Set a time limit on the CI job when a plain runner runs your laws.
- Under Node.js 22, the default node:test reporter is TAP when the output is not a terminal. It shows the message of a failed test but not its `cause`.

**CI must use the command.**

## The time limit

The command stops the runner and its test processes when the whole run takes longer than `--timeout` seconds, 600 by default. It then exits with 2, names each law that had started and did not end, and keeps a failure that an earlier law found. A run of laws that takes longer than 10 minutes needs a higher `--timeout`. There is no time limit for one law or one hook.

## Vitest settings

- Do not use `expect.soft`, `expect.assertions` or `expect.hasAssertions` in a law. The library cannot see them. A failed `expect.soft` fails the test, and the command exits with 2 ([`execution.md`](execution.md#what-a-verification-is)).
- `retry` does not apply to a law: a law runs once, because a retry would draw a new seed and could hide the failure. `bail` stops later laws, which then give 2. A setup file that throws gives 2.
- Laws never run concurrently, also in `describe.concurrent` or with `sequence.concurrent` under a plain `vitest run`: a law would count the `expect` calls of another law as its own.

## Limits

The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits) allows these cases. Each row gives the effect on the exit code of the command.

| Case | In this package | Exit code |
| --- | --- | --- |
| 1. The test process ends before the library can report | node:test: `process.exit()`, a fatal error, a kill or no memory during a law. Vitest: the worker ends. The command stops a law that hangs at its time limit. Under a plain runner, a law that hangs can hang until the CI job limit | 2, and the cause names the law and its seed. Under Vitest, `process.exit()` in an action throws, so the law fails with reason `error`: 1 |
| 2. The runner runs the laws without the command | `node --test` and `vitest run` (see "Plain runners") | The code of the runner. A skipped law can give 0 |
| 3. The runner skips a law with no signal | A file in `laws/` whose name does not end in `.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs`, such as `wallet.spec.ts` | Not detected. 0 if the other laws pass |
| 4. The language tool cannot start the command | `npx` cannot find or start the bin. Without `--no`, `npx` can download another package named `lexlegis` | 1. No lexlegis code runs |
| 5. A hook reports an error only through a runner state | Under Vitest, a failed `expect.soft` in a hook throws nothing, so the search does not stop | 2 if the law passed. 1 if the law failed |
| 6. The runner cannot stop other laws after a hook failure | A plain runner. Under the command, laws that already run at the same time in one Vitest file | 2 under the command |
| 7. The runner never gives a law to the library | A law class with no `lawTest` call, or a `lawTest` call that no code reaches, in a file that has another law. A law file with no law test at all gives 2 | Not detected. 0 if the other laws pass |
| 8. Project code imitates or changes the output or the filters of the runner | A setup file, plugin or law file that changes `test`, test names, the internal `LEXLEGIS_` values or the event stream of the runner. A test filter in `NODE_OPTIONS` is detected and gives 2 | 0 is possible |
| 9. Output looks like the end of a test run when the process dies | Not known to apply. The command reads events and records, not lines of text | None |

Other limits:

- An error that your application throws outside a promise that the library awaits, for example in a timer, does not reach the law. The runner reports it, and the command exits with 2. Under Vitest, such an error after the last test of the run can be lost: a plain `vitest run` can then exit with 0.
- A law file that no runner loads is invisible. Only approval of changes to `laws/` guards it ([`law-protection.md`](law-protection.md)).
- Under node:test, a law that fails and a later test in the same file that ends the process give 2, and the cause names the file, not the test.
- Version 0.1 supports Linux and macOS. Windows is not supported, because file modes and signals behave differently there.

[ADR 0003](../adr/0003-verification.md), [ADR 0004](../adr/0004-command-runners-discovery.md) and [ADR 0005](../adr/0005-time-limit.md) record the decisions behind these limits.

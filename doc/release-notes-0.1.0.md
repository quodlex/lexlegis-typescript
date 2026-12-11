# Release notes: @quodlex/lexlegis 0.1.0 (draft)

**Status: draft.** The owner has not published this version. The version in `package.json` stays `0.0.0`, and `"private": true` stays, until the owner decides to publish (plan 09, unit 09.4).

This is the first version of lexlegis for TypeScript and JavaScript. It follows version 0.1 of the [lexlegis specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md). **The specification is a draft**, so the shape of laws, reports and exit codes can still change in a later version.

## What it does

- You write a law: a class with `given()`, `actions()` and `check(c)`. The library searches for a sequence of calls that breaks the law, shrinks it and shows it with a seed that repeats it.
- Laws run under node:test (`@quodlex/lexlegis/node`) and under Vitest 5 or later (`@quodlex/lexlegis/vitest`). Both runners give the same names, errors and results for one seed.
- The command `npx --no -- lexlegis` runs the laws under `laws/` and exits with 0 when each law passed, 1 when a law failed and 2 when laws did not run. It writes a text report and, with `--json=<file>`, the JSON report of the specification.
- `beforeRun` and `afterRun` reset stored state between runs. The optional entry point `@quodlex/lexlegis/pg` rolls back a PostgreSQL database after each run.
- The package has no runtime dependency. Vitest is an optional peer dependency.

## Requirements

- Node.js 22.18 or later, on Linux or macOS. Windows is not supported.
- Vitest 5 or later, only to run laws under Vitest.
- `pg` 8, only for `@quodlex/lexlegis/pg`.

## Things to know

- A pass is not proof. It means only that the search found no failure.
- A later change of the draws or of the shrinking passes changes what a seed gives. A seed of this version can give other steps in a later version.
- CI must use the command. Plain `node --test` and `vitest run` cannot give exit code 2, do not detect two laws with one name and write no JSON report.
- A report can hold secrets or personal data. Use test data only.
- [`guide/report.md`](guide/report.md) lists every limit of the command and the runners.

## Install

```sh
npm install --save-dev @quodlex/lexlegis
```

[`guide/install.md`](guide/install.md) shows each step from an empty project to a first result.

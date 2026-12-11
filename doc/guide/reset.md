# Reset state between runs

A law runs many times. Each run must start from the same stored state, or a failure cannot be repeated. A law resets that state in two hooks: `beforeRun` and `afterRun`. The rules are in the [Reset section of the specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#reset).

This guide covers the hooks, what happens when a hook fails, and what a reset does not undo. [`laws.md`](laws.md) covers the law form.

## The hooks

| Method | Runs | Without an override |
| --- | --- | --- |
| `beforeRun(): void \| Promise<void>` | Before each run | Nothing happens |
| `afterRun(): void \| Promise<void>` | After each run | Nothing happens |

The library awaits each hook until it settles. One run has this order:

1. The factory gives a new law object.
2. `beforeRun`.
3. `given`.
4. `actions`, the checks and the steps.
5. `afterRun`.

The next run starts only after `afterRun` of this run settled.

This example rolls back a database transaction after each run:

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

This reset is wrong if the application commits, or takes another connection from a pool. For PostgreSQL with `pg`, the optional adapter `@quodlex/lexlegis/pg` handles these cases ([`database.md`](database.md)).

To use one reset in many laws, put the hooks in an abstract base class that extends `Law`. A law that overrides an inherited hook must call `await super.beforeRun()` or `await super.afterRun()`.

## Facts about the reset

- The core resets nothing outside the new law object that the factory gives. Hook code does all other reset. A factory that passes a shared object shares its state.
- Hooks run for every run, also in the repeat, shrinking and replay, so a slow hook costs more.
- `afterRun` runs after a failed `beforeRun`. It must cope with a `beforeRun` that stopped part way.
- `afterRun` also runs after a failed check, after an error in `given`, `actions`, a condition, a choice function, an action or a check, and after a configuration error in a run.
- A hook must `await` every promise that it starts. A promise that a hook does not await is not part of the reset, and its rejection is not a hook failure.
- The library does not detect these three cases, and no error appears:
  - An override that does not call the inherited hook. The inherited reset does not run.
  - An override that calls an async inherited hook without `await`. The library does not wait for it. The inherited reset can end after the next run started, and its rejection is unhandled.
  - A misspelled hook name, for example `beforerun`. The method never runs.

  Use `override` and the TypeScript option `noImplicitOverride`, and a lint rule for promises that are not awaited, such as `@typescript-eslint/no-floating-promises`.
- `beforeEach` and `afterEach` of node:test and Vitest run once for each law, not once for each run.
- Do not run laws at the same time, for example with `test.concurrent` or `sequence.concurrent`. Their runs share stored state, and the reset of one law undoes the state of another.
- A hook that never settles is not stopped by the library. Under the command, the time limit (`--timeout`, 600 seconds by default) stops the runner and gives exit code 2. Under a plain runner, the hook hangs (limit 4).
- Under Vitest, `expect.soft` in a hook is not supported (limit 3).
- Hooks can destroy data. The library does not check which database a hook uses. Use a disposable database.
- A hook error can hold application data or credentials. The library shows its text as the application wrote it, for example in CI logs. Do not put secrets in a hook error.

## When a hook fails

A hook fails when it throws any value, or returns a promise that rejects with any value. This includes `undefined`, a string, a class in `rejections()` and an `AssertionError`.

- The law stops. No other run starts, also in the repeat and in shrinking. After a failed `beforeRun`, `afterRun` still runs once.
- The test of the law fails with an error named `HookError`. Its message names the law, the hook and the run number, then the thrown value. The run number counts every run of the law: search, repeat and shrinking.

  ```text
  lexlegis: hook failure: law stock_never_negative, afterRun, run 3: Error: connection is closed
  ```

- If both hooks fail in one run, the message has one line for each, `beforeRun` first. If the law found a failure before the hook failed, the message shows that failure and its seed. Otherwise it shows the seed.
- The record of the law says `did not run`. The library does not judge the law as passed, failed or vacuous.
- Under the command, the laws that start later, in the same file or in another file, do not run. Each one says which law had the hook failure. The command exits with 2 and writes no JSON file.

## What remains after a run

| Remains after a run | What you can do |
| --- | --- |
| Sent HTTP requests, email, jobs on a queue | Replace the client or queue with a fake, or clear it in a hook |
| Module variables, singletons, `globalThis`, `process.env` | Restore them in a hook |
| Spies, mocks, fake timers and stubbed globals or environment variables of the test runner | Restore them in `afterRun`. The runner restores them per test, not per run |
| In-process caches and external caches | Create a new one or clear it in a hook |
| Files | Delete or recreate them in a hook |
| Timers, intervals, pending promises, workers and child processes that a run started. They can change stored state after `afterRun` and break reset and replay | Stop them and wait for them in `afterRun` |
| Writes that the application commits, or that use another connection, also from a connection pool | Use another isolation method. See the [open question of the specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#open-questions) |
| Statements that commit implicitly, and sequences that a rollback does not return. This depends on the database | Recreate the database or do not depend on ID values |
| The real clock and the random numbers of the application | Inject a clock and a random source |
| Anything after a process ends: `process.exit`, an uncaught exception, a signal, a time limit of CI | Clean the state in `beforeRun` |

The tests of this package show three of these rows: a law whose hooks roll back a transaction, and whose action sets a module variable, writes a file and commits a row through a second connection. At the start of the next run, all three changes remain.

## Limits

1. **No command, no stop.** Plain `node --test` and `vitest run` do not stop other laws after a hook failure, and exit with code 1, not 2. The test of the law still fails. Under the command, laws that already run at the same time continue to their end.
2. **The process ends before the report.** After `process.exit`, an uncaught exception, a signal or a time limit of CI, the library cannot call `afterRun`. Under the command the exit code is 2. Under node:test, `process.exit` in a hook ends the file, and the record stays `started`. Under Vitest, `process.exit` throws, which is a hook failure.
3. **Errors that only the runner sees.** Under Vitest, a failed `expect.soft` in a hook throws nothing, so the search does not stop, and later runs can use state that was not reset. The test still fails. Under the command the exit code is 2 if the law passed, and can be 1 if the law failed. A promise that a hook does not await, and that rejects, has the same effect: under the command the exit code is 2 if the law passed.
4. **A hook that never settles.** `lawTest` sets no time limit. On Node.js 24 and 26 such a hook hangs the process, even when nothing keeps the event loop alive. Only on Node.js 22 does node:test end the test when the event loop is empty. Under the command, the time limit stops the runner and gives exit code 2. Under a plain runner, the process waits until something outside it ends it. Set a time limit on your CI job.

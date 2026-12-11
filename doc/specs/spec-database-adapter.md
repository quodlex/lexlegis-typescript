# Database adapter PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Nothing is built yet against this document. "APV" means "assumption pending validation". Behavior of `pg` (node-postgres), of PostgreSQL and of the libraries named here is APV unless this document says that a check showed it. No trial of this design has run. The only checks are these, on 2026-12-10: `npm view` gave `pg` 8.23.1, `mysql2` 3.26.6, `better-sqlite3` 13.2.0, `kysely` 0.29.9 and `drizzle-orm` 0.45.4 as the newest versions, and `node:sqlite` in the `node:22.18` image ran `BEGIN`, `SAVEPOINT` and `ROLLBACK TO` with an experimental warning.

Prefix: `DB`

## Problem and goal

A developer writes a law for a Node.js application that stores rows in PostgreSQL. Each run must start from the same rows. Otherwise a law can pass or fail for the wrong reason, and a seed stops repeating a failure. The reset hooks of `spec-reset.md` allow this, but the developer must write the reset. Three facts make that hard:

- JavaScript has no standard database interface, as Go has `database/sql`. Each driver and each ORM (object-relational mapper, a library that maps rows to objects) has its own shape.
- An application usually takes a pool (a set of connections that it borrows from). A transaction lives on one connection. A pool can send the next statement to another connection, outside the transaction.
- The application begins and commits its own transactions. On PostgreSQL, one failed statement stops the whole transaction until a return to a savepoint. A law that expects a rejected write and then continues cannot work with a plain outer transaction.

Goal: the developer calls `begin` in `beforeRun` and `rollback` in `afterRun`, gives the pool-shaped handle of the adapter to the application, and every run leaves the rows as they were. If the adapter detects that it cannot undo a run, the developer is told and no pass is reported. Automated coding agents are secondary users. They need errors that say what to fix.

Success criteria:

- A law whose application writes, commits and fails statements through the handle leaves no changed row after the run, on PostgreSQL with `pg`.
- The [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md), with the balance in a table, meets its expected result under node:test and under Vitest.
- A run that ends the outer transaction never gives a passed law.
- One documentation page tells the developer what the adapter does not undo.

## Scope

### In scope

| Topic | Priority |
|---|---|
| Entry point `@quodlex/lexlegis/pg`: begin, handle, rollback (DB-1, DB-2) | Must |
| Application transactions as savepoints (DB-3) | Must |
| Guarded statements outside application transactions (DB-4) | Must |
| Detection of a lost or ended outer transaction (DB-5) | Must |
| The pool shape: leases, waits, pass-through of `pg` query options (DB-6) | Must, except the items marked "Next" |
| The limits page and the tested versions (DB-7, DB-8) | Must |

If time is short, cut the "Next" items of DB-6 first. No other story depends on them. Do not cut DB-4 or DB-5.

### Out of scope

| Topic | Document or reason |
|---|---|
| `Law`, actions, discovery | [`spec-law-authoring.md`](spec-law-authoring.md) |
| Run loop, limits, checks, rejections | [`spec-execution.md`](spec-execution.md) |
| `beforeRun`, `afterRun`, hook failures, reset limits of the core | [`spec-reset.md`](spec-reset.md) |
| Seeds, repeat, shrinking, replay | [`spec-replay-shrinking.md`](spec-replay-shrinking.md) |
| Report, command, JSON, exit codes, the time limit of the command | [`spec-reporting.md`](spec-reporting.md) |
| Approval of changes to `laws/` | [`spec-law-protection.md`](spec-law-protection.md) |
| MySQL (`mysql2`), SQLite (`node:sqlite`, `better-sqlite3`) and other drivers | Rejected for now. See [Design decision](#design-decision). Each needs its own entry point and ADR when a real user needs it |
| ORM-specific adapters (Prisma, Drizzle, Kysely, TypeORM, Knex) | An ORM that accepts a `pg` pool can take the handle (APV, Unit 0 records which). No ORM is a supported claim |
| Cursors and streams (`pg-cursor`, `pg-query-stream`), the callback forms of `pg` | Refused with an error (DB-6). No real need yet |
| `pg-native`, `postgres` (porsager), `@neondatabase/serverless` and other PostgreSQL clients | Not tested, so not supported |
| Creating, migrating, seeding or wiping a database | The developer prepares a disposable database |
| Isolation by database copy, template database or truncation, real commits | Not in 0.1. See the open items |
| Concurrent use of one handle by two laws | The command runs one law file at a time ([ADR 0004](../adr/0004-command-runners-discovery.md)). The specification leaves concurrent actions out of 0.1 |
| Settings or options for the adapter | No real need yet |

## Terms and public API

The [specification terms](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#terms) apply. This document adds:

| Term | Meaning |
|---|---|
| Outer transaction | The transaction that `begin` starts and `rollback` ends |
| Handle | The pool-shaped object that `tx.pool` returns. The application uses it in place of a `pg.Pool` |
| Lease | The client-shaped object that `tx.pool.connect()` returns. It stands for a borrowed connection |
| Application transaction | A transaction that the application begins on a lease |
| Savepoint | A marker inside a transaction. The database can return to it |
| Guard | A savepoint that the adapter puts around one statement |
| Control statement | A statement that begins or ends a transaction, such as `BEGIN`, `COMMIT` or `ROLLBACK` |
| Escape | The outer transaction ended, or its connection was lost, before `rollback` |

The project owner accepted this design on 2026-12-10. ADR 0006, "Database adapter API", records it (see [Documentation deliverables](#documentation-deliverables)). The module is `src/pg.ts`, and the entry point is `@quodlex/lexlegis/pg`. The package has no peer dependency on `pg`.

```ts
// @quodlex/lexlegis/pg
interface PgClient {          // the part of a pg.Client that the adapter uses
  connect(): Promise<void>;
  query(config: { text: string; values?: unknown[] }): Promise<unknown>;
  end(): Promise<void>;
  on(event: 'error' | 'end', listener: (...args: any[]) => void): unknown;
}

function begin(client: PgClient): Promise<Tx>;

class Tx {
  readonly pool: PgPool;      // the handle
  rollback(): Promise<void>;  // safe to call twice
}

interface PgPool {            // the part of a pg.Pool that the handle has
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<QueryResult>;
  connect(): Promise<PgLease>;
  end(): Promise<void>;
  on(event: string, listener: (...args: any[]) => void): this;
}

interface PgLease {
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<QueryResult>;
  release(err?: Error | boolean): void;
}
```

`QueryConfig` and `QueryResult` are structural types of the adapter with the fields of `pg` that it passes on. The adapter does not import `pg` at run time or for its types. The developer creates the client, so the developer chooses its settings, such as SSL and timeouts. `Shop` and `testUrl` belong to the application.

```ts
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node'; // or '@quodlex/lexlegis/vitest'
import { begin, type Tx } from '@quodlex/lexlegis/pg';
import pg from 'pg';
import { Shop } from '../src/shop.ts';

class StockNeverNegativeLaw extends Law {
  tx?: Tx;
  shop!: Shop;

  override async beforeRun() {
    this.tx = await begin(new pg.Client({ connectionString: testUrl, connectionTimeoutMillis: 5000 }));
  }

  override async afterRun() {
    await this.tx?.rollback();
  }

  given() {
    this.shop = new Shop(this.tx!.pool);
  }

  // actions() and check() as usual
}

lawTest(() => new StockNeverNegativeLaw());
```

## Design decision

This is the main decision of this document. The project owner accepted it on 2026-12-10. ADR 0006 records it before the build.

**Decision: one adapter for one driver, `pg`, in the entry point `@quodlex/lexlegis/pg`. The developer passes a new `pg.Client`. The adapter returns a pool-shaped handle that runs every statement on that one connection.** The handle maps the control statements of the application to savepoints, puts a guard around every other statement outside an application transaction, and detects an escape with a first savepoint, as the Go adapter does ([Go ADR 0006](https://github.com/quodlex/lexlegis-go/blob/main/doc/adr/0006-database-sql-adapter-api.md)).

Why this is the smallest adapter that gives real value:

- A useful adapter must sit between the application and the connection. Without that, it cannot turn an application commit into a savepoint, and on PostgreSQL the first failed statement stops every later statement of the run. A law that tests a rejected write, which is the common case, then fails. So the adapter must wrap the object that the application calls.
- In JavaScript that object is driver-specific. `pg` uses a pool with `connect()` and `release()`, `mysql2` uses `beginTransaction()` and `execute()`, and `node:sqlite` is synchronous. One wrapper for all three is three wrappers behind one name. The [architecture rules](../rules/architecture.md) forbid an abstraction before a second real use.
- `pg` is the common PostgreSQL driver for Node.js. Its pool shape is also what several ORMs and query builders accept (APV). PostgreSQL is the database where a hand-written reset fails worst, because of the stopped transaction.
- The pool shape solves the pooled-connection trap. The application keeps its usual code: it calls `pool.query` and `pool.connect()`. The handle behaves as a pool with one connection, so every statement runs inside the outer transaction. No second connection can exist.
- The adapter takes a client that the developer creates. So it imports nothing from `pg`, needs no peer dependency, and keeps the rule that the package has no runtime dependency.

Rejected alternatives:

| Alternative | Why rejected |
|---|---|
| (b) A driver-agnostic adapter that takes `{ query(sql: string): Promise<unknown> }` on one dedicated connection and sends only `BEGIN`, `SAVEPOINT` and `ROLLBACK` itself. The application uses the same connection directly | It cannot see the statements of the application. An application `BEGIN` on MySQL commits the outer transaction. An application `COMMIT` on PostgreSQL commits it. On PostgreSQL a failed statement stops the run. So it fails for any application with transactions or expected errors. What remains is the first-savepoint check, which is about five lines that a developer can write in the two hooks |
| (b+) The same interface, wrapped: the adapter returns a guarded `query` function | The application does not call a bare `query` function. It calls a pool, a client, an ORM or a `mysql2` connection. The wrapper fits only an application that was written against that exact function |
| (c) A JavaScript `Proxy` around any driver object that intercepts its query methods | It depends on the internals of each driver, for example whether `mysql2` sends `beginTransaction` through `this.query`. It needs SQL rules for three dialects and a test matrix of three drivers. It is the largest option, not the smallest |
| (d) Truncation or a template database copy before each run | It works with real commits, other connections and pools, and needs no wrapper. But it needs a list of tables or a second database, resets to empty or to a copy and not to the rows before the run, and is slow for 500 runs (APV). The specification keeps the isolation method as an [open question](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#open-questions). See the open items |
| (e) Adapters for an ORM, such as Prisma or Drizzle | There are many ORMs and each has its own transaction API. An ORM that takes a `pg` pool can take the handle (APV) |
| (f) `mysql2` or SQLite first, or all three at once as Go does | No user has asked. Go and PHP needed three databases because `database/sql` and Laravel give one shape for all. TypeScript has no such shape. Each new driver is a new entry point with its own ADR, when a real user needs it, as [Go ADR 0001](https://github.com/quodlex/lexlegis-go/blob/main/doc/adr/0001-database-reset-in-layers.md) says for native `pgx` |
| `begin(config)`, where the adapter creates the `pg.Client` | The adapter must then import `pg` at run time, which needs an optional peer dependency and an exception to the [architecture rules](../rules/architecture.md). A client that the developer creates gives the same guarantee: `begin` connects it, so nobody used it before |
| A real `pg.Pool` subclass | It depends on the internals of `pg` and needs a runtime import of `pg` |

The cost of this decision: MySQL and SQLite users get no adapter. A TypeScript application that types its dependency as the `pg.Pool` class needs a cast or a narrower type (see the open items). Code that needs a feature of a real pool that the handle does not have fails.

## Requirements

The specification section on [reset](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#reset) defines the rules. `spec-reset.md` defines when the hooks run and what a hook failure does. The adapter reports a problem only through the errors of `begin`, `rollback` and the statements. It does not import the core. Every error that the adapter creates is an `Error` whose message starts with `lexlegis/pg:`.

### DB-1 Roll back the rows of each run

As a developer, I want the rows restored after each run, so that all runs start from the same data.

- Given a law that uses the adapter, when `given` or an action inserts, updates or deletes rows through the handle, then later steps see the change.
- Given that run ends, when another connection reads the database, then the rows are as before the run.
- Given a run ends with a failed check, an error, a rejection or a thrown value in a check, when `afterRun` calls `rollback`, then the rows are restored.
- Given several search, repeat, shrink or replay runs, when each run starts, then it sees no row from an earlier run.
- Given any run, when the application calls `pool.query`, `pool.connect()` and the `query` of a lease, then every statement runs on the one connection of the client, which a test shows with `pg_backend_pid()`.
- Given the application calls `pool.end()`, such as in the close method of a repository, when it runs a later statement, then the statement fails with a `lexlegis/pg:` error. `rollback` still restores the rows and resolves. This is not an escape.
- Given a law uses two `Tx` values for two databases and calls `rollback` on both, when one rollback fails, then the other still happens. The guide shows `Promise.allSettled` for this.

### DB-2 Begin and end safely

As a developer, I want setup and cleanup that are safe in hooks, so that a broken database gives one clear error.

- Given a value that has no `connect`, `query`, `end` or `on` function, when `begin` is called, then it rejects with a `lexlegis/pg:` error that says that it needs a new `pg.Client`.
- Given a client that is already connected, a server that cannot be reached, or a transaction that cannot start, when `begin` is called, then it rejects with a `lexlegis/pg:` error that keeps the `pg` error as `cause`. No connection stays open.
- Given a client with `connectionTimeoutMillis` and a server that does not answer, when `begin` is called, then it rejects within that time. The adapter has no time limit of its own for the connection (APV: `pg` applies the limit).
- Given `begin` failed and `beforeRun` threw, when `afterRun` calls `this.tx?.rollback()`, then it does nothing and resolves.
- Given `rollback` was called, when it is called again, then it resolves and does nothing. This holds also if the first call rejected.
- Given `rollback` was called, when the application uses the handle or a lease again, then the statement rejects with a `lexlegis/pg:` error and nothing reaches the database.
- Given a statement is running, when `rollback` is called, then it waits for that statement and then rolls back. Statements that wait for the connection reject with a `lexlegis/pg:` error.
- Given the application left a lease or an application transaction open, when `rollback` is called, then it does not wait for them. It rolls back, ends the client and resolves.
- Given the final rollback fails, when `rollback` returns, then it rejects with a `lexlegis/pg:` error and has ended the client.
- Given a law whose `begin` or `rollback` rejects, when the developer runs `npx --no -- lexlegis --runner=node`, then the exit code is 2. The same holds for `npx --no -- lexlegis --runner=vitest`.
- Given any error that the adapter creates, when it is shown, then it holds no connection string and no password. A `pg` error is passed on unchanged.

### DB-3 Run application transactions

As a developer, I want my application to begin, commit and roll back as usual, so that I do not change its code for a law.

The adapter reads each statement of a text without comments, quoted text, dollar-quoted bodies, case and surrounding white space, and ignores empty statements ([ADR 0006 amendment](../adr/0006-database-adapter-api.md#amendment-2026-12-10)). A text with one statement is a control statement only if that statement is one of: `BEGIN`, `BEGIN WORK`, `BEGIN TRANSACTION`, `START TRANSACTION`, `COMMIT`, `COMMIT WORK`, `COMMIT TRANSACTION`, `END`, `END WORK`, `END TRANSACTION`, `ROLLBACK`, `ROLLBACK WORK`, `ROLLBACK TRANSACTION`, `ABORT`, `ABORT WORK` or `ABORT TRANSACTION`. A statement that starts with `BEGIN` or `START TRANSACTION` and has more words, or starts with `COMMIT`, `END`, `ROLLBACK` or `ABORT`, an optional `WORK` or `TRANSACTION`, and `AND`, is an unsupported control statement.

- Given a lease, when the application sends `BEGIN` and then `COMMIT`, then the next step sees the writes.
- Given that commit, when the run ends, then the writes are gone. The commit released a savepoint and committed nothing.
- Given a lease, when the application sends `BEGIN` and then `ROLLBACK`, then its writes are gone and earlier writes of the run remain.
- Given a statement fails inside an application transaction, when the application sends `ROLLBACK`, then later statements work.
- Given a statement failed inside an application transaction, when the application sends `COMMIT`, then the adapter returns to the savepoint of that transaction and resolves as PostgreSQL does for a commit of a failed transaction. The writes of that transaction are gone, and later statements work (APV: `pg` gives no error and the command `ROLLBACK`).
- Given an application transaction is open, when the application sends `BEGIN` again, then nothing changes and the statement resolves, as PostgreSQL does with a warning (APV). Given no application transaction is open, when the application sends `COMMIT` or `ROLLBACK`, then nothing changes and the statement resolves (APV).
- Given the application asks for an isolation level, a read-only transaction, `DEFERRABLE` or `COMMIT AND CHAIN`, when it sends that statement, then it rejects with a `lexlegis/pg:` error that says that this is not supported. Nothing reaches the database.
- Given a text with several statements, one of which is a control or savepoint statement, such as `INSERT ...; COMMIT`, when it runs, then it rejects with a `lexlegis/pg:` error that says that this is not supported. Nothing reaches the database.
- Given a control statement through `pool.query`, not through a lease, when it runs, then it rejects with a `lexlegis/pg:` error that says to use a lease for a transaction. On a real pool, the next statement can run on another connection, so this is an application fault.
- Given an application transaction, when the application sends `SAVEPOINT`, `RELEASE SAVEPOINT` or `ROLLBACK TO SAVEPOINT` with its own name, then the adapter passes it on unchanged (APV: nested transactions of ORMs work this way). Given the same statement outside an application transaction, then it rejects with a `lexlegis/pg:` error, because the release of a guard would remove that savepoint.
- Given several transactions in sequence, when each begins, then each uses a new savepoint name that starts with `lexlegis_`.
- Given the application calls `release` with an error while an application transaction is open, when the lease ends, then the adapter returns to the savepoint of that transaction. `pg` destroys the connection in that case, and the server rolls back (APV). This is "Next".

### DB-4 Keep working after a failed statement

As a developer, I want a failed statement to behave as it does outside a transaction, so that a law can test a rejected write and then continue.

- Given a statement outside an application transaction fails, such as a duplicate key, when the next statement runs, then it works. Earlier writes of the run remain.
- Given the failed statement used `pool.query` or the `query` of a lease, with text, with values or with a config object, when the next statement runs, then the same result holds for each form.
- Given a statement fails with a `pg` error, when the application receives it, then it is the same object as `pg` gave. `instanceof`, `code` and `constraint` work as without the adapter. A rejection entry works unchanged.
- Given a statement that writes and returns rows, such as `INSERT ... RETURNING`, when it resolves, then the write remains for the run.
- Given a statement that the server cancels because of `statement_timeout`, when the next statement runs, then it works and `rollback` resolves (APV).
- Given a text with several statements that does not end the outer transaction, when one of them fails, then the guard undoes the whole text, as PostgreSQL does for an implicit transaction (APV).

### DB-5 Stop when the rollback cannot be trusted

As a developer, I want to know when a run escaped the transaction, so that I do not trust results from dirty data.

The adapter sets one savepoint just after `BEGIN` and returns to it before the final rollback. If that savepoint is gone, the outer transaction ended (APV).

- Given the application sends a text that holds a control statement among other statements, such as `INSERT ...; COMMIT`, when the guard cannot be released, then the statement rejects with a `lexlegis/pg:` error and `rollback` rejects later.
- Given the application sends `PREPARE TRANSACTION`, when the next statement or `rollback` runs, then it rejects (APV).
- Given the server ends the connection, such as with `pg_terminate_backend`, when later statements run, then they reject and no new connection is opened. `rollback` rejects. The test process does not end with an unhandled `error` event, under node:test and under Vitest, because the adapter listens to `error` and `end` on the client.
- Given a guard cannot be released or returned to, when the statement returns, then it rejects with a `lexlegis/pg:` error, and `rollback` rejects later.
- Given a statement fails and the return to its guard also fails, when the application reads the error, then it is the `lexlegis/pg:` error and its `cause` is the `pg` error. A rejection entry that matches the `pg` class does not match it, so the run fails with reason `error`.
- Given `pg` gives up on a statement because of its client `query_timeout`, when the next statement runs, then the adapter treats the connection as lost, which is an escape (APV: `pg` does not cancel the statement on the server).
- Given any of these cases, when the error of `rollback` is read, then it says that the outer transaction ended or was lost, and that rows can remain.
- Given the adapter saw an escape, when the application then runs anything on the handle or a lease, then it rejects with a `lexlegis/pg:` error and nothing reaches the database. Without this rule, each later write would commit on its own.
- Given a law with one of these cases, when the developer runs `npx --no -- lexlegis --runner=node` or `npx --no -- lexlegis --runner=vitest`, then the exit code is 2. That law is not shown as passed.

Detection can come as late as the end of the run. Rows that an escape committed stay in the database. So can writes that ran before the detection. The adapter cannot undo them.

### DB-6 Use the handle as a pool

As a developer, I want the handle to behave like a `pg` pool with one connection, so that a law does not fail where the application works.

- Given a lease is open, when the application calls `pool.query` or `pool.connect()`, then the call waits until the lease is released, as a pool with one connection does.
- Given the application starts several statements at once, such as with `Promise.all`, when they run, then the adapter runs them one after another, each with its own guard, and each resolves with its own result.
- Given a call waits for the connection for 10 seconds while a lease holds it, when the limit passes, then it rejects with a `lexlegis/pg:` error that says that a lease or an application transaction holds the connection. It is not an escape. Without this limit, an application that calls `pool.query` inside its own transaction hangs. `lawTest` sets no time limit ([ADR 0004](../adr/0004-command-runners-discovery.md)), and only the time limit of the command ends the hang, after 600 seconds by default ([ADR 0005](../adr/0005-time-limit.md), [RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)). The limit is a design choice that no measurement supports.
- Given a lease, when the application calls `release` twice, or `query` after `release`, then the call throws or rejects with a `lexlegis/pg:` error.
- Given a config object with `values`, `name`, `rowMode` or `types`, when the application runs it, then the adapter passes the object to `pg` unchanged and the result is the same as without the adapter.
- Given a text with several statements, when it resolves, then the result is the array that `pg` gives.
- Given a query with a callback, a `Submittable` such as `pg-cursor`, or `pool.connect` with a callback, when the application calls it, then it throws or rejects with a `lexlegis/pg:` error that says that this form is not supported.
- Given the application calls `pool.on('error', listener)` or `pool.on('connect', listener)`, when the law runs, then the call returns the handle and the adapter emits no event. This is "Next".

### DB-7 Know what the adapter does not undo

As a developer or a coding agent, I want a list of the limits, so that I can handle them.

The page is `doc/guide/database.md`. It links to the reset guide that `spec-reset.md` delivers for effects outside the database. It must state at least:

- Use a disposable database, never a production one. The adapter does not check which database it connects to.
- Nothing is committed. Faults of isolation, of deferred constraints at commit and of work after a commit stay hidden. `NOTIFY` is never delivered.
- Application transactions are savepoints. Isolation levels, read-only and deferrable transactions return an error.
- A control statement through `pool.query` returns an error. Use a lease for a transaction.
- With a lease or an application transaction open, a statement through `pool.query` waits. After 10 seconds it rejects.
- PostgreSQL sequences, such as `serial` and identity columns, are not reset. Do not depend on ID values.
- `now()` and `CURRENT_TIMESTAMP` return the start time of the transaction. Each run is one outer transaction, so every step of a run sees the same time, also after an application commit. A law about expiry or about order by a column such as `created_at` can pass or fail only because of the adapter. Use `clock_timestamp()` or pass the time from the application.
- Raw savepoint statements outside an application transaction, and control statements inside a text with several statements, are not supported. The second is an escape.
- A statement that PostgreSQL refuses inside a transaction fails, such as `CREATE INDEX CONCURRENTLY`, `VACUUM` and `CREATE DATABASE`.
- Writes through any other connection or pool stay. Another connection can block on locks of the outer transaction.
- The handle is not a `pg.Pool`. `instanceof pg.Pool` is false, and pool counters such as `totalCount` do not exist. Cursors, streams and callbacks return an error.
- Do not give the client that you passed to `begin` to the application. Its statements would skip the guards and the savepoint mapping.
- Do not call `pool.end()` before the run ends. Later statements of the run fail.
- A client `query_timeout` that passes is an escape. Use the server setting `statement_timeout`.
- Each run opens a new connection. The cost is not measured.
- After a process crash, the adapter does not run `rollback`. The server ends the transaction when the connection closes (APV).
- Without the command, node:test and Vitest can run law files in parallel. Two files on one database can then block each other. Run laws through `npx --no -- lexlegis`, or give each file its own database.
- Only `pg` and PostgreSQL in the versions of DB-8 are supported. MySQL, SQLite and other clients are not.

Acceptance:

- Given the guide, when a test reads it, then each item above is present with the exact API names.
- Given a law that takes a sequence value and writes through a second `pg.Client`, when the run ends, then the sequence value is used and the row of the second client remains, as the page says.
- Given a law that reads `now()`, commits an application transaction and reads `now()` in a later step, when both values are compared, then they are equal.

### DB-8 Add only what I use

As a developer, I want the adapter to be optional and tested on named versions, so that I know it fits my project.

- Given `package.json`, when a test reads it, then `dependencies` is absent or empty, and `pg` is not in `peerDependencies`. `exports` has the entry `./pg`.
- Given the source of the core and of both runner entry points, when a test reads their imports, then none imports the adapter module or `pg`.
- Given the source of the adapter modules (`src/pg.ts` and its internal `src/pgcontrol.ts`), when a test reads their imports, then they import no module of the core, no runner and no package. They import only Node.js built-in modules and each other, if any.
- Given a project without `pg`, when it imports `@quodlex/lexlegis` and runs the wallet law, then it passes and fails as expected.
- Given the stories DB-1 to DB-7, when CI runs the database tests, then they pass on a real PostgreSQL server with `pg`, on every Node.js version of [ADR 0001](../adr/0001-public-api.md).
- Given the wallet law with its balance in a table, when CI runs it through the command with the seed set, under node:test and under Vitest, then it fails with the bug and passes without it.
- Given a database server that the tests cannot reach, when the tests run, then they fail. They do not skip.

Proposed test targets, all APV: PostgreSQL 18 (`postgres:18`) and `pg` 8.23.1. The plan pins exact versions, and the guide lists them.

## Non-functional requirements

- Performance: no target, because nothing is measured. Each run opens a connection, and each guarded statement sends two extra statements. Unit 0 records the time of 500 runs. Whether this is fast enough stays an [open question](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#open-questions) that `spec-execution.md` owns.
- Security: the adapter adds no connection string or password to a message (DB-2). It does not check which database it connects to. The guide requires a disposable database.
- Reliability: DB-5 prevents a pass after a detected escape. The adapter listens to `error` on the client, so a lost connection does not end the test process.
- Scale: one connection for each `Tx`. One statement at a time on it.
- Privacy: the adapter stores and sends no data of its own.
- Observability: error texts that start with `lexlegis/pg:` and name the failed operation. A development tool has no production telemetry.
- Rollout: new and opt-in by import. There is nothing to migrate. To stop using it, write the two hooks by hand.
- Compatibility: Node.js 22.18 or later, as [ADR 0001](../adr/0001-public-api.md) says. The source follows `erasableSyntaxOnly`. A change to the API of this document needs an ADR.
- Boundaries: the adapter is one module with its own entry point. The core and the runner entry points never import it ([architecture rules](../rules/architecture.md)).

## UX and design

The interface is a TypeScript module, error texts and one guide page. There is no graphical interface, so responsive layout and visual accessibility do not apply. Messages are plain text and do not depend on color.

- First use: prepare a migrated test database, add `pg` to the project, add the two hooks, pass `tx.pool` to the application.
- Empty state: a law without the adapter is unchanged.
- Errors: DB-2, DB-3, DB-5 and DB-6. A missing table fails the law as any other error does.
- Slow or offline database: `connectionTimeoutMillis` of the client limits the wait in `begin` (DB-2). The guide example sets it.
- Reuse: `pg`, the reset hooks and the report of the command.

## Phases

| Unit | Stories | Depends on | Risk | Done when |
|---|---|---|---|---|
| 0. Trial | DB-3 to DB-6 | none | High. Every `pg` and PostgreSQL behavior here is APV | A throwaway prototype outside the repository shows each APV item, or records what is missing. It also records whether Kysely, Drizzle and Prisma with its `pg` adapter accept the handle, and the time of 500 runs. ADR 0006 is then written |
| 1. Connection and rollback | DB-1, DB-2, DB-8 (package and imports) | Unit 0, ADR 0006, [`spec-law-authoring.md`](spec-law-authoring.md), run loop of [`spec-execution.md`](spec-execution.md), hooks of [`spec-reset.md`](spec-reset.md) | Medium | Tests pass, except exit code assertions |
| 2. Transactions, guards and pool shape | DB-3, DB-4, DB-6 | Unit 1 | High. The control statement rules and the queue | Tests pass |
| 3. Escape | DB-5 | Unit 2 | High. Detection depends on server and client events | Tests pass, except exit code assertions |
| 4. Command, guide and CI | DB-7, exit codes of DB-2 and DB-5, the CI criteria of DB-8 | Units 1 to 3, command of [`spec-reporting.md`](spec-reporting.md) | Medium | Exit code and guide tests pass under both runners. CI runs the database tests |

## Testing and traceability

All stories are tested at the integration level with real laws, as the [testing rules](../rules/testing.md) require. No test uses a fake driver or a fake database. A pure function, such as the recognizer of control statements, can also have unit tests.

The database tests run with `docker compose` against a real PostgreSQL server, through `scripts/node.sh` on the same network. `pg` is a `devDependency` only. A separate npm script runs these tests, so that `npm test` needs no server. The adapter does not depend on the test runner, so its stories run under node:test. The criteria that name the command or a test runner run under both runners: the exit codes of DB-2 and DB-5, the lost connection of DB-5 and the wallet case of DB-8. A law that must fail or stop is a fixture under `test/fixtures/db/<case>/laws/` and runs through `npx --no -- lexlegis` in a child process. An assertion of exit code 2 also checks that standard error holds the `lexlegis/pg:` message or the law name, so that a fixture that was not found cannot pass the test. Tests that depend on chance set `LEXLEGIS_SEED`, or the law has one possible choice.

| Story | Integration test file (proposed) | Key scenarios (details in the story) |
|---|---|---|
| DB-1 | `test/db/rollback.test.ts` | Stock law leaves no row, after a failure and a thrown check, one backend process, `pool.end()` then rollback, two databases |
| DB-2 | `test/db/lifecycle.test.ts` | Bad client, used client, unreachable server with a time limit, double rollback, rollback during a statement, open lease, exit 2 under both runners, no password |
| DB-3 | `test/db/transaction.test.ts` | Commit then rollback of the run, application rollback, commit after a failed statement, nested `BEGIN`, stray `COMMIT`, isolation error, control statement on the pool, own savepoints |
| DB-4 | `test/db/guard.test.ts` | Duplicate key in each query form then continue, same error object, `RETURNING`, `statement_timeout`, several statements |
| DB-5 | `test/db/escape.test.ts` | `INSERT ...; COMMIT`, `PREPARE TRANSACTION`, terminated backend under both runners, failed guard return, client `query_timeout`, nothing after an escape, exit 2 under both runners |
| DB-6 | `test/db/pool.test.ts` | Wait for a lease, `Promise.all`, wait limit, double release, config pass-through, refused forms, `on` |
| DB-7 | `test/db/limits.test.ts` | Guide holds each item, sequence and second client remain, same `now()` after commit |
| DB-8 | `test/db/install.test.ts` | Package fields, imports, wallet law in a table under both runners, unreachable server fails |

## Open items

Decided by existing documents:

- The core imports no database code. An adapter is optional and has its own entry point ([architecture rules](../rules/architecture.md)).
- The package has no runtime dependency ([ADR 0001](../adr/0001-public-api.md)). This design keeps that rule, because the adapter does not import `pg`.
- A hook failure gives exit code 2 ([ADR 0003](../adr/0003-verification.md), [HK-5](spec-reset.md#hk-5-stop-when-a-hook-fails)).
- The design, the choice of `pg` and the rejected alternatives: accepted by the project owner on 2026-12-10. ADR 0006, "Database adapter API", records them. ADR 0006 must also add the entry point `@quodlex/lexlegis/pg` to the table of [ADR 0001](../adr/0001-public-api.md), because a public name needs an ADR.
- The ADR number is 0006, because [ADR 0005](../adr/0005-time-limit.md) is the time limit of the command.
- Where the module lives: `src/pg.ts`. It is in flat `src/`, which the [architecture rules](../rules/architecture.md) allow. No rule change is needed.
- No peer dependency on `pg`: decided. The adapter does not import `pg`, and the architecture rule that names only Vitest stays as it is.

Open, each with the recommended answer used above:

1. Closed. Decided above: the design is accepted, and ADR 0006 records it.
2. Closed. The number is 0006.
3. Closed. `src/pg.ts` is in flat `src/`, which the rules allow. No rule change.
4. The type of `tx.pool`. A TypeScript application that types its dependency as the `pg.Pool` class must cast the handle, because the handle has only part of the class. Recommended: keep the structural type and show the cast in the guide. The other choice is to declare the type as `pg.Pool`, which states a shape that the handle does not have.
5. Closed. No peer dependency on `pg`.
6. The isolation method. The specification asks which method works when the application commits its own transactions. Proposed answer for TypeScript: savepoints on one connection, for an application that uses the handle, with the limits of DB-7. It stays open for work after a commit, other connections, and the drivers that are not covered. Truncation or a database copy (alternative d) stays the candidate for those. Unit 0 supplies the evidence.
7. The wait limit of 10 seconds in DB-6. Recommended: fixed, with no option, until a user needs another value.
8. Whether MySQL and SQLite are needed in 0.1. The Go and PHP libraries test three databases. Recommended: no, until a real user asks. The guide says so.
9. This document needs no change to the specification. If Unit 0 shows that PostgreSQL with `pg` cannot meet DB-5, record a required specification change.

## Documentation deliverables

- ADR 0006, "Database adapter API", in `doc/adr/0006-database-adapter-api.md`. It must be accepted before Unit 1. It holds the decision of [Design decision](#design-decision), the rejected alternatives, the signatures of [Terms and public API](#terms-and-public-api), the control statement rules of DB-3, the guard and escape rules of DB-4 and DB-5, the wait limit, the location of the module (`src/pg.ts`), the absence of a peer dependency on `pg` and the new row of the entry point table of ADR 0001.
- The guide page `doc/guide/database.md`: the example law, the tested versions, how to pass the handle to the application (with the cast of open item 4), how to roll back two databases, and every item of DB-7.
- A trial record of Unit 0 in `doc/trials/trial-pg-adapter.md`.
- Rows for this PRD, ADR 0006, the guide page and the trial record in `doc/documentation_index.md`.
- A `CHANGELOG.md` entry when the entry point ships.

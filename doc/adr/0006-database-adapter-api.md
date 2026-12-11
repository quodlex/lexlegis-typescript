# ADR: Database adapter API

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

The [database adapter PRD](../specs/spec-database-adapter.md) asks for a way to restore the rows of a PostgreSQL database after each run. JavaScript has no standard database interface, and each driver has its own shape. An application usually takes a pool, and a pool can send the next statement to another connection, outside the transaction. The application begins and commits its own transactions. On PostgreSQL, one failed statement stops the whole transaction until a return to a savepoint.

The project owner accepted the design of the PRD on 2026-12-10. The [architecture rules](../rules/architecture.md) require an ADR for each public name, and an own entry point for an adapter.

The trial of plan unit 07.0 ran on 2026-12-10 with `pg` 8.23.1 and PostgreSQL 18 ([trial record](../trials/trial-pg-adapter.md)). It showed every APV (assumption pending validation) item of DB-3 to DB-6 that this ADR relies on. No result contradicts the PRD.

## Decision

### One adapter for one driver

- The adapter is for `pg` (node-postgres) and PostgreSQL only. The module is `src/pg.ts`, and the entry point is `@quodlex/lexlegis/pg`.
- The developer creates a new `pg.Client` and passes it to `begin`. The adapter returns a pool-shaped handle. Every statement of the handle runs on that one connection, inside one outer transaction.
- The adapter imports no module of the core, no runner and no package. It does not import `pg` at run time or for its types. So `pg` is not a dependency and not a peer dependency of the package. It is a devDependency for the tests only.
- The core and the runner entry points never import the adapter.
- The adapter has no options.
- MySQL, SQLite and other PostgreSQL clients are not supported in version 0.1. Each needs its own entry point and ADR when a real user needs it.

### Signatures

```ts
// @quodlex/lexlegis/pg
interface PgClient {          // the part of a pg.Client that the adapter uses
  connect(): Promise<unknown>;
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<any>;
  end(): Promise<unknown>;
  on(event: 'error' | 'end', listener: (...args: any[]) => void): unknown;
}

interface QueryConfig {       // the fields of a pg query config that the adapter passes on
  text: string;
  values?: unknown[];
  name?: string;
  rowMode?: 'array';
  types?: unknown;
}

interface QueryResult {       // the fields of a pg query result
  command: string;
  rowCount: number | null;
  rows: any[];
  fields: any[];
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

interface PgLease {           // the part of a pg.PoolClient that a lease has
  query(textOrConfig: string | QueryConfig, values?: unknown[]): Promise<QueryResult>;
  release(err?: Error | boolean): void;
}
```

The entry point exports `begin` and `Tx`, and the types `PgClient`, `PgPool`, `PgLease`, `QueryConfig` and `QueryResult`. A text with several statements resolves with the array that `pg` gives, as with `pg` itself.

The type of `tx.pool` stays structural (PRD open item 4). It is not declared as the `pg.Pool` class, because the handle has only part of that class. Code that is typed against the `pg.Pool` class needs a cast, such as `tx.pool as unknown as pg.Pool`. The guide shows it.

### Begin and rollback

- `begin` checks that the value has the functions `connect`, `query`, `end` and `on`. It adds listeners for `error` and `end` to the client, connects it, and sends `BEGIN` and `SAVEPOINT lexlegis_0`.
- If `begin` fails, it ends the client and rejects. No connection stays open. The adapter sets no time limit for the connection. The client setting `connectionTimeoutMillis` limits it.
- `rollback` stops new statements, rejects the calls that wait for the connection, and waits for the statement that runs. It does not wait for an open lease or an open application transaction. It returns to `lexlegis_0`, sends `ROLLBACK` and ends the client.
- A second call of `rollback` resolves and does nothing, also when the first call rejected.
- After `rollback`, every call on the handle or a lease rejects and reaches no database.
- `pool.end()` makes later statements of the handle reject. It is not an escape, and `rollback` still restores the rows.

### Errors

- Every error that the adapter creates is an `Error` whose message starts with `lexlegis/pg:` and names the failed operation. A `pg` error that caused it is its `cause`.
- A `pg` error of a statement reaches the application unchanged: the same object, so `instanceof`, `code` and `constraint` work.
- No message of the adapter holds a connection string or a password. The adapter never reads the settings of the client.

### One connection, one statement at a time

- The handle acts as a pool with one connection. `pool.connect()` gives a lease that holds the connection until `release`. While a lease holds it, `pool.query` and `pool.connect()` wait.
- A call that waits for the connection while a lease holds it rejects after 10 seconds with a `lexlegis/pg:` error that says that a lease or an application transaction holds it. It is not an escape. A wait behind other `pool.query` calls has no limit, because those calls end on their own. The limit is fixed and has no option (PRD open item 7).
- The adapter runs one statement at a time, in the order of the calls. Statements that start together, such as with `Promise.all`, each get their own guard and their own result.
- `release` a second time throws, and `query` after `release` rejects, with a `lexlegis/pg:` error.
- A config object, with `values`, `name`, `rowMode` or `types`, goes to `pg` unchanged.
- A callback, a `Submittable` (an object with a `submit` function, such as `pg-cursor`) and `pool.connect` with a callback are refused with a `lexlegis/pg:` error.
- `pool.on` returns the handle and emits no event.

### Control statements and application transactions

- A statement is a control statement only if its whole text, without case, surrounding white space and one final `;`, with each run of white space read as one space, is one of: `BEGIN`, `BEGIN WORK`, `BEGIN TRANSACTION`, `START TRANSACTION`, `COMMIT`, `COMMIT WORK`, `COMMIT TRANSACTION`, `END`, `END WORK`, `END TRANSACTION`, `ROLLBACK`, `ROLLBACK WORK`, `ROLLBACK TRANSACTION`, `ABORT`, `ABORT WORK` or `ABORT TRANSACTION`.
- A text that starts with `BEGIN` or `START TRANSACTION` and has more words, or starts with `COMMIT`, `END`, `ROLLBACK` or `ABORT`, an optional `WORK` or `TRANSACTION`, and `AND`, is an unsupported control statement, such as an isolation level, `READ ONLY`, `DEFERRABLE`, `COMMIT AND CHAIN` or `END AND CHAIN`. It rejects with a `lexlegis/pg:` error and reaches no database.
- A text that starts with `SAVEPOINT`, `RELEASE` or `ROLLBACK TO` (also `ROLLBACK WORK TO` and `ROLLBACK TRANSACTION TO`) is a savepoint statement.
- A control statement or a savepoint statement through `pool.query` rejects with a `lexlegis/pg:` error that says to use a lease for a transaction.
- On a lease, `BEGIN` sets a new savepoint `lexlegis_<n>`. `<n>` comes from a counter, never from input. `COMMIT` releases it. `ROLLBACK` returns to it and releases it.
- `COMMIT` after a failed statement: the release fails, so the adapter returns to the savepoint and releases it. The commit resolves with the command `ROLLBACK`, as PostgreSQL does for the commit of a failed transaction.
- `BEGIN` inside an application transaction, and `COMMIT` or `ROLLBACK` outside one, change nothing and resolve with no database call, as PostgreSQL does with a warning.
- A savepoint statement of the application inside an application transaction goes to the database unchanged. Outside one, it rejects with a `lexlegis/pg:` error, because the release of a guard would remove that savepoint.
- The application transaction belongs to the connection, as on a real pool. `release(err)` with an error or `true` returns to the savepoint of an open application transaction. `release()` without an error leaves it open.

### Guards

- Every statement outside an application transaction runs inside a guard: `SAVEPOINT lexlegis_<n>` before it and `RELEASE SAVEPOINT lexlegis_<n>` after it. If the statement fails, the adapter returns to the guard, releases it, and rejects with the `pg` error. Earlier writes of the run remain.
- This holds for each query form, for `INSERT ... RETURNING`, for a statement that `statement_timeout` cancels, and for a text with several statements, which the guard undoes as a whole.
- Statements inside an application transaction run with no guard. A failed statement stops the application transaction, as in PostgreSQL.

### Escape

- An escape is an outer transaction that ended, or a connection that was lost, before `rollback`.
- The adapter detects an escape when:
  - the release of a guard, or the return to it, fails;
  - the return to the savepoint of an application transaction fails;
  - the client emits `error` or `end`, which can happen more than once;
  - `pg` rejects a statement with its client `query_timeout` ("Query read timeout"), because `pg` does not cancel the statement on the server;
  - the return to `lexlegis_0` before the final rollback fails.
- The statement that saw the escape rejects with a `lexlegis/pg:` error. Its `cause` is the `pg` error. So a rejection entry that matches the `pg` class does not match it.
- After an escape, every call on the handle or a lease rejects and reaches no database. `rollback` ends the client and rejects. Its message says that the outer transaction ended or was lost, and that rows can remain in the database.
- Detection can come as late as `rollback`. Rows that an escape committed stay in the database.

### Isolation method

Savepoints on one connection are the isolation method for an application that uses the handle (PRD open item 6). Truncation or a template database copy stays the candidate for what savepoints cannot cover: work after a real commit, other connections and other drivers. It is not part of version 0.1.

### Entry point table of ADR 0001

This ADR adds a row to the entry point table of [ADR 0001](0001-public-api.md), and `./pg` to `exports` in `package.json`:

| Entry point | Exports | Imports a runner |
| --- | --- | --- |
| `@quodlex/lexlegis/pg` | `begin`, `Tx`, `PgClient` (type), `PgPool` (type), `PgLease` (type), `QueryConfig` (type), `QueryResult` (type) | No |

## Rejected alternatives

The PRD lists them with their reasons. In short:

- A driver-agnostic adapter on one connection that the application uses directly. It cannot see the statements of the application, so an application commit or a failed statement breaks the run.
- The same adapter that returns a guarded `query` function. Applications call a pool, a client or an ORM, not a bare function.
- A `Proxy` around any driver object. It depends on the internals of each driver and needs SQL rules for three dialects.
- Truncation or a template database copy before each run. It resets to empty or to a copy, needs a list of tables or a second database, and its speed is not measured.
- Adapters for an ORM such as Prisma or Drizzle.
- `mysql2` or SQLite first, or all three at once.
- `begin(config)`, where the adapter creates the client. The adapter must then import `pg` at run time.
- A real `pg.Pool` subclass. It depends on the internals of `pg` and imports it at run time.

## Consequences

- Nothing is committed. Faults of isolation, of deferred constraints at commit and of work after a commit stay hidden.
- The handle is not a `pg.Pool`. `instanceof pg.Pool` is false. Code typed against the class needs a cast.
- **Drizzle transactions do not work with the handle.** The trial showed that Drizzle 0.45.4 checks `instanceof pg.Pool`. The handle is not one, so Drizzle sends `begin` through `pool.query`, and the adapter refuses it ("use a lease for a transaction"). Plain Drizzle statements work. This is a documented limit of DB-7 in the guide, not a change of this design. Kysely 0.29.9 works. Prisma was not tried.
- `PREPARE TRANSACTION` is detected as an escape. If the server allows prepared transactions, the prepared transaction stays on the server until someone runs `ROLLBACK PREPARED`. The guide says so.
- A client `query_timeout` that passes is an escape. Use the server setting `statement_timeout`.
- An application that calls `pool.query` inside its own transaction waits 10 seconds, then gets an error.
- Each run opens a new connection. The trial measured 500 runs of a small wallet law with a table in 12.1 seconds, about 24 ms per run.
- MySQL and SQLite users get no adapter.
- A change to the signatures needs a new ADR.

## Amendment (2026-12-10)

The control statement rule reads each statement of a text, not the whole text. The adapter skips comments, quoted strings and names, and dollar-quoted bodies, as PostgreSQL reads them (a block comment nests, and a backslash escapes in an `E` string), and splits the rest at `;`. The adapter cannot know the server setting `standard_conforming_strings`, so it also reads a text that holds a backslash as a server with that setting off does, where a backslash escapes a quote in every string. If the two readings differ, the text is an unsupported control statement. Empty statements do not count. A text with one statement is classified as before, so `COMMIT;;`, `-- done` followed by `COMMIT`, and `/* c */ BEGIN` are control statements. A text with several statements, any of which is a control or savepoint statement, such as `INSERT ...; COMMIT`, is an unsupported control statement: it rejects with a `lexlegis/pg:` error and reaches no database. Before, such a text reached the database, committed the outer transaction, and was found afterwards as an escape, when its rows were already committed. Tools that wrap a test in a transaction fail closed on a statement they cannot keep inside it, so the adapter refuses the text rather than detect the damage after it. A `BEGIN ... END` in a function body is inside dollar quotes, so it is not read as a control statement. A `CREATE FUNCTION` or `CREATE PROCEDURE` with a SQL-standard body, `BEGIN ATOMIC ... END`, is one statement up to its `END`, as PostgreSQL reads it, so the `;` and the `END` of its body are not control statements. This replaces the first point of "Control statements and application transactions" and the `INSERT ...; COMMIT` case of "Escape".

# Roll back a PostgreSQL database

The optional entry point `@quodlex/lexlegis/pg` restores the rows of a PostgreSQL database after each run. It works with the `pg` client. It wraps each run in one outer transaction and rolls it back. The decision is [ADR 0006](../adr/0006-database-adapter-api.md).

The adapter covers only the database. [`reset.md`](reset.md) covers the hooks and the effects outside the database, such as files, module variables and sent requests.

## Tested versions

- PostgreSQL 18 (`postgres:18`).
- `pg` 8.23.1.
- Node.js 22, 24 and 26.

`pg` is not a dependency of this package. Add it to your project. The package does not check which version you install.

## Use it

1. Prepare a disposable test database with your schema. The adapter does not create or migrate a database.
2. Add `pg` to your project.
3. In `beforeRun`, call `begin` with a new `pg.Client`. In `afterRun`, call `rollback`.
4. Give `tx.pool` to the application in place of a `pg.Pool`.

```ts
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node'; // or '@quodlex/lexlegis/vitest'
import { begin, type Tx } from '@quodlex/lexlegis/pg';
import pg from 'pg';
import { Shop } from '../src/shop.ts'; // belongs to the application

const testUrl = process.env.TEST_DATABASE_URL; // a disposable database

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

  // actions() and check(c: C) as usual
}

lawTest(() => new StockNeverNegativeLaw());
```

- `begin(client)` connects the client and starts the outer transaction. It needs a new client that is not connected. You create the client, so you choose its settings, such as SSL and `connectionTimeoutMillis`. The adapter has no time limit of its own for the connection.
- `tx.pool` is the handle. It has `query`, `connect`, `end` and `on`, as a `pg.Pool` with one connection.
- `tx.rollback()` rolls back the run and ends the client. A second call does nothing. If `begin` failed, `this.tx` is `undefined`, and `this.tx?.rollback()` does nothing.
- Every error of the adapter starts with `lexlegis/pg:`. It holds no connection string and no password. A `pg` error reaches the application unchanged.
- If `begin` or `rollback` rejects, the hook fails. Under `npx --no -- lexlegis` the exit code is 2.

### Pass the handle to code typed as `pg.Pool`

The handle has only part of the `pg.Pool` class. If your application types its dependency as the class, cast the handle:

```ts
const shop = new Shop(this.tx!.pool as unknown as pg.Pool);
```

The cast does not add the missing parts. A call to a part that the handle does not have fails.

### Two databases

Use one `Tx` for each database. Roll back both with `Promise.allSettled`, so that a failed rollback does not stop the other one, then throw the first error:

```ts
override async afterRun() {
  const results = await Promise.allSettled([this.orders?.rollback(), this.stock?.rollback()]);
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) throw failed.reason;
}
```

## How it works

- `begin` sends `BEGIN` and a first savepoint.
- Every statement of a run goes to the one connection of the client, one statement at a time.
- An application transaction on a lease (`BEGIN`, then `COMMIT` or `ROLLBACK`) becomes a savepoint, named `lexlegis_<n>`. Nothing is committed.
- Every other statement runs inside its own savepoint, a guard. A failed statement, such as a duplicate key, returns to its guard, so the next statement works, as it does outside a transaction.
- `rollback` returns to the first savepoint, then rolls back the outer transaction. If the first savepoint is gone, the outer transaction ended before the rollback. This is an escape.

## Escapes

An escape means that the outer transaction ended, or its connection was lost, before `rollback`. Then rows can remain in the database. The adapter detects these cases:

- `PREPARE TRANSACTION`. If the server allows prepared transactions, the prepared transaction stays on the server until someone runs `ROLLBACK PREPARED`.
- The server ends the connection, for example with `pg_terminate_backend`. The adapter listens to the `error` and `end` events of the client, so the test process does not end.
- A guard that cannot be released or returned to.
- A client `query_timeout` that passes.

After an escape, every later call rejects, and nothing reaches the database. `rollback` rejects with a message that says that the outer transaction ended or the connection was lost, and that rows can remain. Under `npx --no -- lexlegis` the exit code is 2. The adapter cannot undo the rows that an escape committed, or writes that ran before it found the escape.

## Limits

- Use a disposable database, never a production one. The adapter does not check which database it connects to.
- Nothing is committed. Faults of isolation, of deferred constraints at commit and of work after a commit stay hidden. `NOTIFY` is never delivered.
- Application transactions are savepoints. Isolation levels, read-only transactions and deferrable transactions return a `lexlegis/pg:` error. This holds for each `BEGIN` or `START TRANSACTION` with more words, such as `BEGIN ISOLATION LEVEL SERIALIZABLE` or `START TRANSACTION READ ONLY`, and for `COMMIT AND CHAIN`.
- A control statement through `pool.query` returns a `lexlegis/pg:` error. Use a lease (`pool.connect()`) for a transaction.
- With a lease or an application transaction open, a statement through `pool.query` waits. After 10 seconds it rejects with a `lexlegis/pg:` error. The limit is fixed.
- PostgreSQL sequences, such as `serial` and identity columns, are not reset. Do not depend on ID values.
- `now()` and `CURRENT_TIMESTAMP` return the start time of the transaction. Each run is one outer transaction, so every step of a run sees the same time, also after an application commit. A law about expiry, or about order by a column such as `created_at`, can pass or fail only because of the adapter. Use `clock_timestamp()` or pass the time from the application.
- Raw savepoint statements (`SAVEPOINT`, `RELEASE SAVEPOINT`, `ROLLBACK TO SAVEPOINT`) outside an application transaction return a `lexlegis/pg:` error. Inside an application transaction they pass unchanged. A text with several statements that holds a control or savepoint statement, such as `INSERT ...; COMMIT`, returns a `lexlegis/pg:` error and reaches no database. Send `COMMIT` alone. A `BEGIN ... END` inside a dollar-quoted function body is allowed.
- A statement that PostgreSQL refuses inside a transaction fails, such as `CREATE INDEX CONCURRENTLY`, `VACUUM` and `CREATE DATABASE`.
- Writes through any other connection or pool stay. Another connection can block on the locks of the outer transaction.
- The handle is not a `pg.Pool`. `instanceof pg.Pool` is `false`, and pool counters such as `totalCount` do not exist. Cursors (`pg-cursor` and other `Submittable` objects), streams and callbacks return a `lexlegis/pg:` error.
- Drizzle: `db.transaction()` does not work with the handle. Drizzle 0.45.4 checks `instanceof pg.Pool`. The handle is not one, so Drizzle sends `begin` through `pool.query`, and the adapter refuses it. Plain Drizzle statements work. Kysely 0.29.9 works, also with transactions. Prisma was not tried.
- Do not give the client that you passed to `begin` to the application. Its statements would skip the guards and the savepoint mapping.
- Do not call `pool.end()` before the run ends. Later statements of the run fail with a `lexlegis/pg:` error. `rollback` still restores the rows.
- A client `query_timeout` that passes is an escape. Use the server setting `statement_timeout` instead.
- Each run opens a new connection. The cost is not measured. A trial measured about 24 ms for each run of a small law on one host.
- After a process crash, the adapter does not run `rollback`. The server ends the transaction when the connection closes.
- Without the command, node:test and Vitest can run law files in parallel. Two files on one database can then block each other. Run laws through `npx --no -- lexlegis`, or give each file its own database.
- Only `pg` and PostgreSQL in the versions above are supported. MySQL, SQLite and other clients are not.

# Trial: `pg` adapter (unit 07.0)

Date: 2026-12-10. Plan: [plan 07](../plans/plan-07-database-adapter.md#unit-070-trial-can-change-the-design-can-run-early). PRD: [database adapter](../specs/spec-database-adapter.md).

## Setup

- PostgreSQL 18 (`postgres:18`) from `test/db/compose.yaml`, on the internal network `lexlegis-db`, with no published port.
- `pg` 8.23.1, `kysely` 0.29.9 and `drizzle-orm` 0.45.4, on Node.js 24 in Docker. They were installed in a throwaway directory, not in the package.
- A throwaway prototype of `begin`, the handle and `rollback`: one connection, `BEGIN` and a first savepoint `lexlegis_0`, application transactions as savepoints, a guard savepoint around every other statement outside an application transaction, and one statement at a time.
- The run commands were `scripts/db-test.sh 24 sh -c '...'`. The script started the server, ran the code on its network, and removed the server with `down -v`.
- The prototype and its dependencies were deleted after the trial.

## Results

Each line is an APV item of the PRD. "Shown" means that the trial showed the behavior that the PRD states.

| Item | Story | Result |
| --- | --- | --- |
| Savepoint mapping | DB-3 | Shown. `BEGIN` and `COMMIT` on a lease became a savepoint and its release. The next statement saw the write. `BEGIN` and `ROLLBACK` removed only that write. After the final rollback, a second connection saw no row |
| `COMMIT` after a failed statement | DB-3 | Shown. Plain `pg` gives no error, and the result command is `ROLLBACK`. Nothing is committed. The prototype returned to the savepoint and gave the same result |
| A nested `BEGIN`, a stray `COMMIT` or `ROLLBACK` | DB-3 | Shown. Each resolves with no error. PostgreSQL sends a notice: "there is already a transaction in progress" or "there is no transaction in progress" |
| Guards with text, values and config objects | DB-4 | Shown. A duplicate key in each form, through the pool and through a lease, gave the `pg` `DatabaseError` with code `23505` and constraint `t_pkey`. The next statement worked and the earlier write remained. `INSERT ... RETURNING` kept its write. A config object with `name` and `rowMode: 'array'` passed through unchanged |
| `statement_timeout` | DB-4 | Shown. The cancelled statement gave code `57014`. The return to the guard worked, the next statement worked, and the final rollback resolved |
| A text with several statements | DB-4, DB-6 | Shown. When the third of three inserts failed, the return to the guard removed all three. A text of two `SELECT` statements resolved with an array of two results |
| `INSERT ...; COMMIT` in one text | DB-5 | Shown. PostgreSQL commits the outer transaction. The release of the guard fails with `25P01` ("RELEASE SAVEPOINT can only be used in transaction blocks"). The return to `lexlegis_0` fails the same way. The prototype rejected the statement, every later statement and `rollback`. The committed row remained in the database, as the PRD says |
| `PREPARE TRANSACTION` | DB-5 | Shown. With the default `max_prepared_transactions = 0`, the statement fails with `55000` ("prepared transactions are disabled") and the server ends the outer transaction. With `max_prepared_transactions = 5`, the statement succeeds and the session has no transaction. In both cases the return to the guard fails with `25P01`, so the adapter detects an escape. In the second case a prepared transaction stays on the server until someone runs `ROLLBACK PREPARED` |
| `pg_terminate_backend` | DB-5 | Shown. The client emitted `error` twice (first with code `57P01`, then without a code) and then `end`. Later statements and `rollback` rejected. Without an `error` listener, the Node.js process ended with an unhandled `error` event and exit code 1. With a listener, it continued. Tried in a plain Node.js process only. The runs under node:test and Vitest are tests of unit 07.4 |
| Client `query_timeout` | DB-5 | Shown. `pg` rejected with "Query read timeout" and did not cancel the statement: the server still showed it as active. The next statement on that client also timed out, because it waited behind the running statement. So the connection cannot be trusted, and treating it as an escape is right |
| `release(err)` with an open transaction | DB-3 (Next) | Shown with a real `pg.Pool`. `pg` destroyed the connection, the server process ended, and the inserted row was not in the database. The next lease used a new connection |
| One connection for the pool, a lease and `Promise.all` | DB-1, DB-6 | Shown. `pg_backend_pid()` gave one value for all calls |

## Libraries that take the handle

| Library | Result |
| --- | --- |
| Kysely 0.29.9 with `PostgresDialect({ pool: tx.pool })` | Works. Plain statements, a transaction that commits, a transaction that the application rolls back by a thrown error, and a duplicate key with code `23505` all behaved as on a real pool. Nothing remained after the final rollback |
| Drizzle 0.45.4 with `drizzle({ client: tx.pool })` | Partly. Plain statements work. `db.transaction()` fails: Drizzle tests `instanceof Pool` of `pg`. The handle is not a `pg.Pool`, so Drizzle treats it as a client and sends `begin` through `pool.query`. The prototype refused that, as DB-3 requires ("use a lease for a transaction") |
| Prisma with its `pg` adapter | Not tried. It needs a schema and a generated client. The trial did not set this up |

## Time of 500 runs

A wallet law with the balance in a table: `beforeRun` calls `begin` with a new `pg.Client`, `afterRun` calls `rollback`, and up to 20 actions update one row, with a check after each step. The skeleton `runLaw` ran 500 runs in 12.1 seconds, about 24 ms per run, on Node.js 24 with a CPU limit of 4. Client and server ran on one host. The balance in the table was 100 after the search.

## Gaps and contradictions

- No result contradicts the PRD. PostgreSQL with `pg` can meet DB-5 for each case tried.
- Drizzle transactions do not work with the handle. The PRD makes no claim for any ORM, so this is not a contradiction. The guide must say it. A later decision could accept a control statement through `pool.query` when no lease is open, but that is a design change for ADR 0006 and the owner.
- `PREPARE TRANSACTION` with prepared transactions enabled leaves a prepared transaction on the server. The guide must say it.
- `pg_terminate_backend` gives two `error` events. The adapter must accept more than one.
- Not tried: Prisma, and the lost connection under node:test and Vitest (unit 07.4 tests both).

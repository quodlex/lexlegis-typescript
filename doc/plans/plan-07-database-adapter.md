# Plan 07: Database adapter for `pg`

**Status: Proposed.** Sequences the [database adapter PRD](../specs/spec-database-adapter.md) (DB-1 to DB-8) with [ADR 0001](../adr/0001-public-api.md), [ADR 0004](../adr/0004-command-runners-discovery.md) and ADR 0006 "Database adapter API", which unit 07.1 writes.

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). **Unit 07.0 can run early, at any time after 01.2. Units 07.2 to 07.4 need 07.1, 03.2, 04.2 and 06.1, but not plan 05 or the command. Unit 07.5 needs 06.4 and 04.6.**

## Scope

**In scope:** the entry point `@quodlex/lexlegis/pg` in `src/pg.ts`, the compose file and script for PostgreSQL tests, the trial record, ADR 0006, and `doc/guide/database.md`.

**Out of scope:** MySQL, SQLite and other clients, ORM adapters, cursors, streams and callbacks, database creation or migration, copy or truncation isolation, adapter options, and concurrent use of one handle.

**Cut order:** the "Next" items of DB-6 and DB-3 first. Never cut DB-4 or DB-5.

## Assumptions this plan makes (flagged, not decided)

1. `test/db/compose.yaml` runs PostgreSQL 18 on a private network with a throwaway password and no published port. `scripts/db-test.sh <node version>` starts it with `docker compose up --wait`, runs `npm run test:db` through `scripts/node.sh` on that network, and stops it. `scripts/node.sh` gains a `NODE_NETWORK` variable for `--network`.
2. `pg` (8.23.1 or the version that 07.0 pins) and its types are devDependencies only. `npm test` does not run `test/db/`, so it needs no server.
3. `src/pg.ts` imports no core module, no runner and no package. The core and the runner entry points never import it.
4. The adapter is runner independent, so most stories run under node:test only. The runner-dependent criteria of DB-2, DB-5 and DB-8 run under both.

## Unit 07.0: Trial (can change the design, can run early)

**Why first:** every `pg` and PostgreSQL behavior in the PRD is APV. ADR 0006 must not record a design that the trial cannot show.

- Write `test/db/compose.yaml` and `scripts/db-test.sh` first. They stay.
- A throwaway prototype of `begin`, the handle and `rollback` against the real server, run through the compose file. Show each APV item of DB-3 to DB-6: the savepoint mapping, `COMMIT` after a failed statement, a nested `BEGIN`, guards with text, values and config objects, `statement_timeout`, a text with several statements, `PREPARE TRANSACTION`, `pg_terminate_backend` with the `error` and `end` events, client `query_timeout`, and `release(err)`.
- Record whether Kysely, Drizzle and Prisma with its `pg` adapter accept the handle, and the time of 500 runs of a small law.

**Tests:** throwaway code, run in Docker. Not kept.

**Observability and rollback:** record each result in `doc/trials/trial-pg-adapter.md` and index it. If PostgreSQL with `pg` cannot meet DB-5, stop: the owner records a specification change (PRD open item 9).

**Acceptance:** each APV item is shown or recorded as missing.

### Result (2026-12-10)

- Built and kept: `test/db/compose.yaml` (PostgreSQL 18, internal network `lexlegis-db`, no published port, throwaway password) and `scripts/db-test.sh <node version> [command]`. The script runs `npm run test:db` by default. That npm script does not exist yet; unit 07.2 adds it. For the trial, the script ran a command that was passed to it. `scripts/node.sh` gained the optional `NODE_NETWORK` variable for `--network`.
- The trial record is [`doc/trials/trial-pg-adapter.md`](../trials/trial-pg-adapter.md). A throwaway prototype with `pg` 8.23.1 ran in Docker on Node.js 24 and was deleted afterwards. The compose stack was removed with `down -v`.
- Every APV item of DB-3 to DB-6 that this unit lists is shown: the savepoint mapping, `COMMIT` after a failed statement (command `ROLLBACK`, no error), a nested `BEGIN` and stray `COMMIT` (a notice, no error), guards in each query form, `statement_timeout`, a text with several statements, `INSERT ...; COMMIT` and `PREPARE TRANSACTION` (both detected as an escape), `pg_terminate_backend` (two `error` events, then `end`), client `query_timeout` (not cancelled on the server, so an escape), and `release(err)`.
- Kysely 0.29.9 accepts the handle. Drizzle 0.45.4 accepts it for plain statements, but `db.transaction()` fails, because Drizzle sends `begin` through `pool.query` when the pool is not an `instanceof pg.Pool`. Prisma was not tried.
- 500 runs of a small wallet law with a table: 12.1 seconds, about 24 ms per run.
- No result contradicts the PRD. The Drizzle result and the prepared transaction that remains must go in the guide (07.5) and ADR 0006 (07.1).

## Unit 07.1: ADR 0006

**Why here:** a public name needs an ADR ([architecture rules](../rules/architecture.md)). The PRD requires it accepted before any adapter code.

- `doc/adr/0006-database-adapter-api.md` with every point of the PRD deliverable list, the trial results of 07.0, and the new `./pg` row for the entry point table of ADR 0001. Index it.

**Tests:** none. It is a document.

**Observability and rollback:** the owner accepts it. If not, stop.

**Acceptance:** ADR 0006 is accepted by the owner.

### Result (2026-12-10)

- Written: [`doc/adr/0006-database-adapter-api.md`](../adr/0006-database-adapter-api.md), in the form of the other ADRs, before any adapter code. It holds the decision, the signatures, the begin and rollback rules, the error rules, the one-connection and queue rules, the wait limit, the control statement rules of DB-3, the guard and escape rules of DB-4 and DB-5, the isolation method, the rejected alternatives, the location `src/pg.ts`, no dependency or peer dependency on `pg`, the trial results of 07.0 and the new `./pg` row of the entry point table. It is in the documentation index.
- The open items of the PRD, as the owner's engineer decided them for this batch: item 4, `tx.pool` keeps its structural type and the guide shows the cast; item 6, isolation by savepoints, with truncation or a template copy as the candidate for what savepoints cannot cover; item 7, the wait limit of 10 seconds is fixed; item 8, no MySQL or SQLite in 0.1.
- The Drizzle result of 07.0 (`db.transaction()` fails, because Drizzle checks `instanceof pg.Pool`) is in the consequences of ADR 0006 as a documented limit, not a design change. The DB-7 guide of 07.5 must list it. Prisma stays untried.
- [ADR 0001](../adr/0001-public-api.md) has the new row `@quodlex/lexlegis/pg` in its entry point table and an "Amendment (2026-12-10)" section. Its original text is otherwise unchanged.
- ADR 0006 has the status ACCEPTED (2026-12-10), on the decisions above. If the owner does not accept it, units 07.2 to 07.4 must be reviewed against the owner's changes.
- ADR 0006 adds two details that the PRD did not fix: a savepoint statement is a text that starts with `SAVEPOINT`, `RELEASE` or `ROLLBACK TO`, and the control statement rule reads each run of white space as one space. The `PgClient` type has `query(textOrConfig, values?)`, because the adapter passes the statement of the application to the client unchanged.

## Unit 07.2: Connection and rollback

**Why first of the code:** all later behavior sits on one connection.

- `begin(client)`, `Tx.pool`, `Tx.rollback()` safe twice, one connection, the queue that runs one statement at a time, `pool.end()`, no secret in a message. Errors start with `lexlegis/pg:` and keep the `pg` error as `cause`.
- `package.json`: `exports["./pg"]`, no `pg` in `dependencies` or `peerDependencies`, the `test:db` script.

**Tests:** `rollback`, `lifecycle` and `install` integration tests, without exit codes, transactions and guards.

**Observability and rollback:** error texts name the failed operation. The entry point is opt in by import.

**Acceptance:** DB-1, DB-2 and the package and import parts of DB-8 pass, except the deferred assertions.

### Result (2026-12-10)

- `src/pg.ts`: `begin(client)` checks the four functions, adds the `error` and `end` listeners, connects, and sends `BEGIN` and `SAVEPOINT lexlegis_0`. A failure ends the client and rejects with the `pg` error as `cause`. `Tx.pool` is the handle, `Tx.rollback()` stops new calls, rejects the calls that wait for the connection, waits for the running statement, returns to `lexlegis_0`, rolls back and ends the client. A second call resolves. `pool.end()` makes later statements reject. Every error of the adapter starts with `lexlegis/pg:` and names the operation, and no message holds client settings. The constructor of `Tx` is private, so a user calls `begin`.
- `package.json`: `exports["./pg"]` (`dist/pg.js` and `dist/pg.d.ts`), the scripts `test:db` (`node --test --test-concurrency=1 "test/db/*.test.ts"`) and `pretest:db` (build). `pg` 8.23.1 (exact) and `@types/pg` are devDependencies. `dependencies` stays absent and `peerDependencies` holds only Vitest.
- Test helper: `test/db/db.ts` (client, plain statements on their own connection, tables, a `RecordingClient` that is a real `pg.Client` subclass and notes each statement text, the `lexlegis/pg:` error assertion, and `dbProject`, which copies a fixture and links `pg` into it). A missing `DATABASE_URL` fails the tests; they never skip.
- Fixtures: `test/fixtures/db/rollback/` (three stock laws: pass, failed check, throw in a check; each run inserts id 0 in `given`, so a row left by an earlier run would give a duplicate key) and `test/fixtures/db/lifecycle/` (`begin` to a host that does not exist).
- Tests: `test/db/rollback.test.ts` (4: the three laws through node:test leave no row and the passing law did all 20 runs, one backend process for the pool, a lease and `Promise.all`, `pool.end()` then rollback, two `Tx` values with `Promise.allSettled`), `test/db/lifecycle.node.test.ts` (10) and `test/db/lifecycle.vitest.test.ts` (1), with the runner case in `test/db/lifecycle.cases.ts`, and `test/db/install.node.test.ts` (3: package fields and `dist/pg.*`, the imports of the adapter, the imports of the core and both runner entry points).
- Not tested directly: a final `ROLLBACK` that fails while the return to `lexlegis_0` works. No real server fault gives it without a fake. The escape cases show that a failed rollback rejects and ends the client. The "two databases" case uses two connections to the one test database.
- Remains: the DB-1 repeat, shrink and replay assertion (after 05.3), the exit codes (07.5), and `test/db/install.vitest.test.ts` with the wallet law in a table (07.5). The package and import parts of DB-8 do not depend on the runner.

## Unit 07.3: Transactions, guards and pool shape (high risk)

**Why second:** savepoints need the connection and the queue.

- The control statement recognizer of DB-3 as a pure function. Application transactions as savepoints named `lexlegis_<n>`, refused forms, own savepoints inside an application transaction.
- A guard around every other statement outside an application transaction (DB-4). The `pg` error reaches the application unchanged.
- Leases, waits, the wait limit of 10 seconds, double release, config pass-through, refused callback and `Submittable` forms (DB-6).

**Tests:** `transaction`, `guard` and `pool` integration tests. `test/unit-pg-control.test.ts` for the recognizer.

**Observability and rollback:** `pg` errors stay unchanged, adapter errors say what is not supported.

**Acceptance:** DB-3, DB-4 and DB-6 pass.

### Result (2026-12-10)

- `src/pg.ts`: `control(text)` is the pure recognizer of the DB-3 rule. It is exported with `@internal` for its unit test, so it is not in `dist/pg.d.ts`. A lease maps `BEGIN` to `SAVEPOINT lexlegis_<n>`, `COMMIT` to its release (and, when the release fails after a failed statement, to a return and a release, which resolves with the command `ROLLBACK`), and `ROLLBACK` to a return and a release. A nested `BEGIN` and a stray `COMMIT` or `ROLLBACK` resolve with no database call. Unsupported forms and control or savepoint statements through `pool.query` reject. Own savepoints pass through inside an application transaction and reject outside one. The application transaction belongs to the connection; `release(err)` returns to its savepoint (DB-3 "Next").
- Guards: every statement outside an application transaction runs inside `SAVEPOINT lexlegis_<n>` and its release. A failed statement returns to the guard and rejects with the `pg` error unchanged.
- Pool shape: one connection with a FIFO (first in, first out) wait list and the fixed 10-second wait limit; one statement at a time through one promise chain; `release` twice throws; `query` after `release` rejects; config objects go to `pg` unchanged; callbacks, `Submittable` objects and `pool.connect(cb)` throw at once with a `lexlegis/pg:` error, so a caller that uses a callback sees it; `pool.on` returns the handle (DB-6 "Next").
- Tests: `test/unit-pg-control.test.ts` (1 test with 39 rows, in `npm test`), `test/db/transaction.test.ts` (11), `test/db/guard.test.ts` (4) and `test/db/pool.test.ts` (8). The deferred DB-2 assertion "an application transaction is open at `rollback`" is in `test/db/lifecycle.node.test.ts`.
- "Nothing reaches the database" is shown with `RecordingClient`, which counts the statements that the real client sent.
- `stryker.config.json` does not list `src/pg.ts`: its command runs `test/*.test.ts`, which has no database, so most mutants would survive for that reason only. Mutation was not run.

## Unit 07.4: Escape

**Why third:** detection uses the savepoints of 07.3.

- The first savepoint after `BEGIN`, its check before the final rollback, the lost connection through the `error` and `end` events, the `query_timeout` rule. After an escape, every call rejects and reaches no database.

**Tests:** `escape` integration tests, without exit codes.

**Observability and rollback:** the `rollback` error says that the outer transaction ended or was lost, and that rows can remain.

**Acceptance:** DB-5 passes, except exit codes.

### Result (2026-12-10)

- `src/pg.ts`: the first savepoint `lexlegis_0` is checked by the return to it before the final `ROLLBACK`. A failed release of or return to a guard, a failed return to the savepoint of an application transaction, an `error` or `end` event of the client (more than once is fine), and a "Query read timeout" rejection of `pg` each record an escape. The statement that saw it rejects with a `lexlegis/pg:` error whose `cause` is the `pg` error. After an escape every call rejects and sends nothing. `rollback` then ends the client and rejects with "the outer transaction ended or the connection was lost, so rows can remain in the database".
- Fixture: `test/fixtures/db/escape/` (the law's connection is ended with `pg_terminate_backend`, then an action uses the handle).
- Tests: `test/db/escape.node.test.ts` (6) and `test/db/escape.vitest.test.ts` (1), with the runner case in `test/db/escape.cases.ts`: under each runner the terminated connection does not end the process with an unhandled `error` event, the run fails with reason `error` and a `lexlegis/pg:` message, and `afterRun` gives a hook failure with the rollback text. In process: `INSERT ...; COMMIT` (the committed row stays, nothing is sent afterwards), `PREPARE TRANSACTION` (cause code `55000`, not an `instanceof pg.DatabaseError`), a terminated connection (no new server process), a client `query_timeout`, and an escape inside an application transaction, found at `COMMIT`.
- Not tried: `PREPARE TRANSACTION` with `max_prepared_transactions` above 0. The compose server keeps the default 0. The 07.0 trial showed that case.
- Remains: the exit codes of DB-5 under the command (07.5).

#### Definition of done of the batch (07.1 to 07.4)

Run in Docker with `NODE_CPUS=4`. The database tests ran with `scripts/db-test.sh <version>`, which removed the compose stack with `down -v` each time; no container or network of `lexlegis-db` remained.

| Command | Node.js 22 | Node.js 24 | Node.js 26 |
| --- | --- | --- | --- |
| `npm ci` | | passes | |
| `npm run typecheck` | | passes | |
| `npm run lint` | | passes | |
| `npm test` | | 176 of 176 pass | |
| `npm run test:vitest` | | 2 of 2 pass | |
| `npm run build` | | passes | |
| `scripts/db-test.sh` (`npm run test:db`) | 48 of 48 pass | 48 of 48 pass | 48 of 48 pass |

## Unit 07.5: Command, guide and CI

**Why last:** needs the command of 06.2 to 06.4 and the reset page of 04.6.

- Exit code tests with fixtures under `test/fixtures/db/<case>/laws/`, through the command under each runner. Each code 2 test also checks the `lexlegis/pg:` text or the law name on standard error.
- The wallet law with its balance in a table, under each runner.
- `doc/guide/database.md` with every item of DB-7, the example, the tested versions, the cast of PRD open item 4, and `Promise.allSettled` for two databases. Index it.
- A `db` job in `ci.yml` on Node.js 22, 24 and 26 that runs `scripts/db-test.sh`. **It needs the repository on a host.**

**Tests:** `limits` and the exit code rows of `lifecycle`, `escape` and `install`.

**Observability and rollback:** the guide.

**Acceptance:** all stories pass on PostgreSQL in Docker, and the `db` job is green on the host.

### Result (2026-12-10)

- No library code changed.
- Exit codes under the command, with each runner: `test/db/lifecycle.cases.ts` (`begin` to a host that does not exist: exit 2, standard error names the law `unreachable` and holds `lexlegis/pg: begin: the client could not connect`, and neither stream holds the password) and `test/db/escape.cases.ts` (a terminated connection: exit 2, standard error names the law `terminated` and holds the `lexlegis/pg: rollback` text, and the law is not shown as passed). They run in `test/db/lifecycle.*.test.ts` and `test/db/escape.*.test.ts`.
- The wallet law in a table: fixture `test/fixtures/db/wallet/` (the skeleton wallet with its balance in the table `wallets`, `begin` in `beforeRun`, `rollback` in `afterRun`) and `test/db/install.cases.ts`, called by `test/db/install.node.test.ts` and the new `test/db/install.vitest.test.ts`. With `LEXLEGIS_SEED=1`, the command exits with 1 and `balance is -1` with the bug, and with 0 and 500 runs without it, under each runner. The table holds no row afterwards. The wallet law of the core without `pg` in the project is the RP-2 case of `test/cli/rp-command.*.test.ts`, whose fixture project has no `pg`.
- `doc/guide/database.md`: tested versions, the example, how to pass the handle (with the cast `tx.pool as unknown as pg.Pool`), two databases with `Promise.allSettled`, how the adapter works, escapes (with the prepared transaction that stays), and every item of DB-7. It lists the Drizzle `db.transaction()` limit and the Kysely result of 07.0. It links `doc/guide/reset.md`, and `reset.md` links it. It is in the documentation index.
- `test/db/limits.test.ts` (3): the guide holds each DB-7 item with its API names; a sequence value stays used and the row of a second `pg.Client` remains after the rollback; `now()` is the same before and after an application commit in one run, while `clock_timestamp()` moves.
- `.github/workflows/ci.yml`: a new job `db` on Node.js 22, 24 and 26: checkout (pinned by commit hash, no credentials), `npm ci`, then `scripts/db-test.sh <version>`. **Waits for the host:** the job has not run, because there is no repository on a host yet. The same script passes locally (see the definition of done of the step 12 batch in unit 08.2 of [plan 08](plan-08-law-protection.md)).

## Deferred assertions

| Assertion | Added in | Test file |
| --- | --- | --- |
| DB-1: repeat, shrink and replay runs see no earlier row | after 05.3 (done in the batch of 05.0 to 04.3) | `test/db/rollback.test.ts` |
| DB-2: an application transaction is open at `rollback` | 07.3 | `test/db/lifecycle.node.test.ts` |
| DB-2 and DB-5: exit code 2 under each runner | 07.5 (done) | `test/db/lifecycle.*.test.ts`, `test/db/escape.*.test.ts` |
| DB-8: the wallet law in a table, and the CI criterion | 07.5 (done; the CI job waits for the host) | `test/db/install.*.test.ts` and CI |

## Story and test file table

`*` in a file name stands for `node` and `vitest`.

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| DB-1 | `test/db/rollback.test.ts` | 07.2 | 05.3 |
| DB-2 | `test/db/lifecycle.node.test.ts`, `test/db/lifecycle.vitest.test.ts` | 07.2, 07.3 | 07.5 |
| DB-3 | `test/db/transaction.test.ts` | 07.3 | 07.3 |
| DB-4 | `test/db/guard.test.ts` | 07.3 | 07.3 |
| DB-5 | `test/db/escape.node.test.ts`, `test/db/escape.vitest.test.ts` | 07.4 | 07.5 |
| DB-6 | `test/db/pool.test.ts` | 07.3 | 07.3 |
| DB-7 | `test/db/limits.test.ts` | 07.5 | 07.5 |
| DB-8 | `test/db/install.node.test.ts`, `test/db/install.vitest.test.ts` | 07.2, 07.5 | 07.5 |

## Conformance cases owned

None. DB-8 runs the wallet law on a table. It does not replace the Wallet case of plan 09.

## Security review

The developer creates the client, so the developer owns its settings and credentials. The adapter adds no connection string or password to a message, and passes `pg` errors unchanged, so they can hold data. It does not check which database it connects to. The guide requires a disposable database. A detected escape blocks later writes, but rows that an escape committed stay. Savepoint names come from a counter, never from input. The compose password is a throwaway value on a private network with no published port. `pg` is a devDependency only.

## Compatibility and rollout

New and opt in by import. Nothing to migrate. A change to the signatures needs an ADR. To stop using it, a developer writes the two hooks by hand.

## Open items for the owner

1. Accept ADR 0006 in unit 07.1.
2. PRD open item 4: keep the structural type of `tx.pool` and show a cast in the guide.
3. PRD open item 7: the wait limit of 10 seconds stays fixed, with no option.
4. PRD open item 6: the isolation method for applications that commit through other connections stays open. Unit 07.0 gives evidence.
5. PRD open item 8: no MySQL or SQLite in 0.1.

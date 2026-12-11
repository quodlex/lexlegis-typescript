// DB-7: what the adapter does not undo, and the guide that lists it.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ids, newClient, sql, start, table } from './db.ts';

test('DB-7: doc/guide/database.md holds each limit with the exact API names', () => {
  const page = readFileSync(join(import.meta.dirname, '..', '..', 'doc', 'guide', 'database.md'), 'utf8');
  const parts = [
    '[`reset.md`](reset.md)',
    'PostgreSQL 18 (`postgres:18`)',
    '`pg` 8.23.1',
    "import { begin, type Tx } from '@quodlex/lexlegis/pg';",
    'this.tx = await begin(new pg.Client(',
    'await this.tx?.rollback();',
    'new Shop(this.tx!.pool)',
    'this.tx!.pool as unknown as pg.Pool',
    'Promise.allSettled',
    'Use a disposable database, never a production one',
    'Nothing is committed',
    '`NOTIFY` is never delivered',
    'Application transactions are savepoints',
    'Isolation levels, read-only transactions and deferrable transactions return a `lexlegis/pg:` error',
    'A control statement through `pool.query` returns a `lexlegis/pg:` error. Use a lease (`pool.connect()`)',
    'After 10 seconds it rejects',
    'sequences, such as `serial` and identity columns, are not reset',
    '`now()` and `CURRENT_TIMESTAMP` return the start time of the transaction',
    '`clock_timestamp()`',
    'Raw savepoint statements (`SAVEPOINT`, `RELEASE SAVEPOINT`, `ROLLBACK TO SAVEPOINT`) outside an application transaction',
    'A text with several statements that holds a control or savepoint statement, such as `INSERT ...; COMMIT`, returns a `lexlegis/pg:` error and reaches no database',
    '`CREATE INDEX CONCURRENTLY`, `VACUUM` and `CREATE DATABASE`',
    'Writes through any other connection or pool stay',
    '`instanceof pg.Pool` is `false`',
    '`totalCount`',
    'Cursors (`pg-cursor` and other `Submittable` objects), streams and callbacks',
    'Drizzle: `db.transaction()` does not work with the handle',
    'Do not give the client that you passed to `begin` to the application',
    'Do not call `pool.end()` before the run ends',
    'A client `query_timeout` that passes is an escape. Use the server setting `statement_timeout`',
    'Each run opens a new connection',
    'After a process crash, the adapter does not run `rollback`',
    'Run laws through `npx --no -- lexlegis`, or give each file its own database',
    'MySQL, SQLite and other clients are not',
    '`ROLLBACK PREPARED`',
  ];
  for (const part of parts) assert.ok(page.includes(part), `database.md lacks ${JSON.stringify(part)}`);
});

test('DB-7: a sequence value stays used, and the row of a second client remains', async () => {
  await sql('DROP TABLE IF EXISTS t_seq');
  await sql('CREATE TABLE t_seq (id serial PRIMARY KEY)');
  await table('t_other');
  const tx = await start();
  const [{ id }] = (await tx.pool.query('INSERT INTO t_seq DEFAULT VALUES RETURNING id')).rows as { id: number }[];
  const other = newClient();
  await other.connect();
  await other.query('INSERT INTO t_other VALUES (1)');
  await other.end();
  await tx.rollback();
  assert.deepEqual(await sql('SELECT id FROM t_seq'), []);
  assert.deepEqual(await ids('t_other'), [1]);
  // The next value after the rollback is not the one that the run took.
  const [{ id: next }] = await sql('INSERT INTO t_seq DEFAULT VALUES RETURNING id');
  assert.ok(next > id, `${next} after ${id}`);
});

test('DB-7: now() is the same before and after an application commit in one run', async () => {
  await table('t_now');
  const tx = await start();
  const [{ t: before }] = (await tx.pool.query('SELECT now() AS t')).rows as { t: Date }[];
  const lease = await tx.pool.connect();
  await lease.query('BEGIN');
  await lease.query('INSERT INTO t_now VALUES (1)');
  await lease.query('COMMIT');
  lease.release();
  await new Promise((r) => setTimeout(r, 20));
  const [{ t: after, c }] = (await tx.pool.query('SELECT now() AS t, clock_timestamp() AS c')).rows as { t: Date; c: Date }[];
  assert.equal(after.getTime(), before.getTime());
  assert.ok(c.getTime() > before.getTime());
  await tx.rollback();
});

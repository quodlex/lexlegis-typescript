// DB-3: application transactions run as savepoints.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { begin } from '../../src/pg.ts';
import { adapterError, ids, idsIn, RecordingClient, dbUrl, start, table } from './db.ts';

test('DB-3: BEGIN and COMMIT on a lease: the next step sees the writes, and the run leaves none', async () => {
  await table('t_commit');
  const tx = await start();
  const c = await tx.pool.connect();
  await c.query('BEGIN');
  await c.query('INSERT INTO t_commit VALUES (1)');
  await c.query('commit;');
  c.release();
  assert.deepEqual(await idsIn(tx, 't_commit'), [1]);
  await tx.rollback();
  assert.deepEqual(await ids('t_commit'), []);
});

test('DB-3: BEGIN and ROLLBACK remove the writes of the transaction, and earlier writes remain', async () => {
  await table('t_abort');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_abort VALUES (1)');
  const c = await tx.pool.connect();
  await c.query('START TRANSACTION');
  await c.query('INSERT INTO t_abort VALUES (2)');
  await c.query('ROLLBACK');
  c.release();
  assert.deepEqual(await idsIn(tx, 't_abort'), [1]);
  await tx.rollback();
});

test('DB-3: a failed statement in an application transaction, then ROLLBACK: later statements work', async () => {
  await table('t_fail_rb');
  const tx = await start();
  const c = await tx.pool.connect();
  await c.query('BEGIN');
  await c.query('INSERT INTO t_fail_rb VALUES (1)');
  await assert.rejects(c.query('INSERT INTO t_fail_rb VALUES (1)'), { code: '23505' });
  await assert.rejects(c.query('SELECT 1'), { code: '25P02' });
  await c.query('ROLLBACK');
  await c.query('INSERT INTO t_fail_rb VALUES (2)');
  c.release();
  assert.deepEqual(await idsIn(tx, 't_fail_rb'), [2]);
  await tx.rollback();
});

test('DB-3: COMMIT after a failed statement resolves with the command ROLLBACK, as PostgreSQL does', async () => {
  await table('t_fail_commit');
  const tx = await start();
  const c = await tx.pool.connect();
  await c.query('INSERT INTO t_fail_commit VALUES (1)');
  await c.query('BEGIN');
  await c.query('INSERT INTO t_fail_commit VALUES (2)');
  await assert.rejects(c.query('INSERT INTO t_fail_commit VALUES (2)'), { code: '23505' });
  const r = await c.query('COMMIT');
  assert.equal(r.command, 'ROLLBACK');
  await c.query('INSERT INTO t_fail_commit VALUES (3)');
  c.release();
  assert.deepEqual(await idsIn(tx, 't_fail_commit'), [1, 3]);
  await tx.rollback();
});

test('DB-3: plain pg also gives the command ROLLBACK for COMMIT of a failed transaction', async () => {
  const c = new pg.Client({ connectionString: dbUrl });
  await c.connect();
  await c.query('BEGIN');
  await assert.rejects(c.query('SELECT 1/0'));
  assert.equal((await c.query('COMMIT')).command, 'ROLLBACK');
  await c.end();
});

test('DB-3: a nested BEGIN, and COMMIT or ROLLBACK outside a transaction, change nothing and resolve', async () => {
  await table('t_stray');
  const client = new RecordingClient({ connectionString: dbUrl });
  const tx = await begin(client);
  const c = await tx.pool.connect();
  await c.query('INSERT INTO t_stray VALUES (1)');
  const sent = client.sent.length;
  assert.equal((await c.query('COMMIT')).command, 'COMMIT');
  assert.equal((await c.query('ABORT')).command, 'ROLLBACK');
  assert.equal(client.sent.length, sent);
  await c.query('BEGIN');
  await c.query('INSERT INTO t_stray VALUES (2)');
  assert.equal((await c.query('BEGIN WORK')).command, 'BEGIN');
  await c.query('END');
  c.release();
  assert.deepEqual(await idsIn(tx, 't_stray'), [1, 2]);
  await tx.rollback();
  assert.deepEqual(await ids('t_stray'), []);
});

test('DB-3: isolation levels, read-only, DEFERRABLE and COMMIT AND CHAIN are refused and reach no database', async () => {
  const client = new RecordingClient({ connectionString: dbUrl });
  const tx = await begin(client);
  const c = await tx.pool.connect();
  const sent = client.sent.length;
  for (const text of ['BEGIN ISOLATION LEVEL SERIALIZABLE', 'START TRANSACTION READ ONLY', 'BEGIN DEFERRABLE', 'COMMIT AND CHAIN']) {
    await adapterError(c.query(text), /not supported/);
  }
  await c.query('BEGIN');
  await adapterError(c.query('COMMIT AND CHAIN'), /not supported/);
  await adapterError(tx.pool.query('BEGIN READ ONLY'), /not supported/);
  assert.equal(client.sent.length, sent + 1);
  await c.query('COMMIT');
  c.release();
  await tx.rollback();
});

test('DB-3: a control statement through pool.query is refused: use a lease for a transaction', async () => {
  const tx = await start();
  for (const text of ['BEGIN', 'COMMIT', 'ROLLBACK', 'SAVEPOINT a', 'RELEASE SAVEPOINT a']) {
    await adapterError(tx.pool.query(text), /Use a lease for a transaction/);
  }
  await adapterError(tx.pool.query({ text: 'begin' }), /Use a lease for a transaction/);
  await tx.rollback();
});

test('DB-3: own savepoints pass through inside an application transaction, and are refused outside one', async () => {
  await table('t_own');
  const tx = await start();
  const c = await tx.pool.connect();
  await adapterError(c.query('SAVEPOINT a'), /savepoint statement outside an application transaction/);
  await c.query('BEGIN');
  await c.query('INSERT INTO t_own VALUES (1)');
  await c.query('SAVEPOINT a');
  await c.query('INSERT INTO t_own VALUES (2)');
  await c.query('ROLLBACK TO SAVEPOINT a');
  await c.query('RELEASE SAVEPOINT a');
  await c.query('COMMIT');
  c.release();
  assert.deepEqual(await idsIn(tx, 't_own'), [1]);
  await tx.rollback();
});

test('DB-3: each transaction and each guard uses a new savepoint name that starts with lexlegis_', async () => {
  const client = new RecordingClient({ connectionString: dbUrl });
  const tx = await begin(client);
  const c = await tx.pool.connect();
  for (let i = 0; i < 3; i++) {
    await c.query('BEGIN');
    await c.query('COMMIT');
  }
  await c.query('SELECT 1');
  c.release();
  await tx.rollback();
  const names = client.sent.filter((s) => s.startsWith('SAVEPOINT ')).map((s) => s.slice('SAVEPOINT '.length));
  assert.equal(names.length, 5);
  assert.equal(new Set(names).size, 5);
  for (const n of names) assert.match(n, /^lexlegis_\d+$/);
});

test('DB-3 (Next): release with an error returns to the savepoint of the open application transaction', async () => {
  await table('t_release_err');
  const tx = await start();
  const c = await tx.pool.connect();
  await c.query('INSERT INTO t_release_err VALUES (1)');
  await c.query('BEGIN');
  await c.query('INSERT INTO t_release_err VALUES (2)');
  c.release(new Error('application fault'));
  assert.deepEqual(await idsIn(tx, 't_release_err'), [1]);
  await tx.rollback();
});

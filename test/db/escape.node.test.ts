// DB-5: the adapter stops when the rollback cannot be trusted.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { begin } from '../../src/pg.ts';
import { escapeRunner } from './escape.cases.ts';
import { adapterError, backends, dbUrl, ids, RecordingClient, sql, start, table } from './db.ts';

escapeRunner('node');

const LOST = /rollback: the outer transaction ended or the connection was lost, so rows can remain in the database/;

test('DB-3: INSERT ...; COMMIT in one text is refused before it reaches the database, so nothing is committed', async () => {
  await table('t_esc_commit');
  const client = new RecordingClient({ connectionString: dbUrl });
  const tx = await begin(client);
  const sent = client.sent.length;
  for (const text of ['INSERT INTO t_esc_commit VALUES (1); COMMIT', 'INSERT INTO t_esc_commit VALUES (1); -- x\n END']) {
    await assert.rejects(tx.pool.query(text), /lexlegis\/pg: pool.query: .*a control statement in a text with other statements are not supported/);
  }
  const c = await tx.pool.connect();
  await assert.rejects(c.query('INSERT INTO t_esc_commit VALUES (1); COMMIT'), /lexlegis\/pg: lease.query: .*not supported/);
  c.release();
  assert.equal(client.sent.length, sent);
  await tx.pool.query('INSERT INTO t_esc_commit VALUES (2)');
  await tx.rollback();
  assert.deepEqual(await ids('t_esc_commit'), []);
});

test('DB-5: PREPARE TRANSACTION is an escape, and the lexlegis/pg error keeps the pg error as cause', async () => {
  await table('t_esc_prepare');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_esc_prepare VALUES (1)');
  // With max_prepared_transactions = 0 (the default), the statement fails and the server ends the outer transaction.
  const err = await adapterError(tx.pool.query("PREPARE TRANSACTION 'lexlegis_test'"), /ROLLBACK TO SAVEPOINT lexlegis_\d+ failed: the outer transaction ended/);
  assert.ok(err.cause instanceof pg.DatabaseError);
  assert.equal(err.cause.code, '55000');
  // A rejection entry for the pg class does not match the error of the adapter.
  assert.ok(!(err instanceof pg.DatabaseError));
  await adapterError(tx.pool.query('SELECT 1'), /ended or the connection was lost/);
  await adapterError(tx.rollback(), LOST);
  assert.deepEqual(await ids('t_esc_prepare'), []);
});

test('DB-5: a terminated connection: later statements reject, no new connection opens, and rollback rejects', async () => {
  const tx = await start({ application_name: 'lexlegis-terminated' });
  const { rows } = await tx.pool.query('SELECT pg_backend_pid() AS pid');
  await sql('SELECT pg_terminate_backend($1)', [rows[0].pid]);
  await adapterError(tx.pool.query('SELECT 1'), /ended or the connection was lost/);
  await adapterError(tx.pool.query('SELECT 1'), /ended or the connection was lost/);
  assert.equal(await backends('lexlegis-terminated'), 0);
  await adapterError(tx.rollback(), LOST);
});

test('DB-5: a client query_timeout that passes is an escape', async () => {
  await table('t_esc_timeout');
  const client = new RecordingClient({ connectionString: dbUrl, query_timeout: 200 });
  const tx = await begin(client);
  await assert.rejects(tx.pool.query('SELECT pg_sleep(1)'), /lexlegis\/pg: the outer transaction ended or the connection was lost/);
  const sent = client.sent.length;
  await adapterError(tx.pool.query('INSERT INTO t_esc_timeout VALUES (1)'), /ended or the connection was lost/);
  assert.equal(client.sent.length, sent);
  await adapterError(tx.rollback(), LOST);
  assert.deepEqual(await ids('t_esc_timeout'), []);
});

test('DB-5: an escape inside an application transaction is found at COMMIT or at rollback', async () => {
  await table('t_esc_app');
  const tx = await start();
  const c = await tx.pool.connect();
  await c.query('BEGIN');
  await c.query('INSERT INTO t_esc_app VALUES (1)');
  // With max_prepared_transactions = 0, the statement fails and the server ends the outer transaction.
  await assert.rejects(c.query("PREPARE TRANSACTION 'lexlegis_test'"));
  await adapterError(c.query('COMMIT'), /ROLLBACK TO SAVEPOINT lexlegis_\d+ failed/);
  c.release();
  await adapterError(tx.rollback(), LOST);
  assert.deepEqual(await ids('t_esc_app'), []);
});

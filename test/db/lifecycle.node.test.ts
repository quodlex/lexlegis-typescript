// DB-2: begin and rollback are safe in hooks.
import assert from 'node:assert/strict';
import { createServer, type Socket } from 'node:net';
import { test } from 'node:test';
import { begin } from '../../src/pg.ts';
import { lifecycleRunner } from './lifecycle.cases.ts';
import { adapterError, backends, ids, newClient, password, start, table } from './db.ts';

lifecycleRunner('node');

test('DB-2: begin refuses a value that is not a client', async () => {
  for (const value of [undefined, null, {}, { connect() {}, query() {}, end() {} }, 'postgres://x']) {
    await adapterError(begin(value as never), /begin needs a new pg\.Client/);
  }
});

test('DB-2: begin with a client that is already connected rejects with the pg error as cause and ends the client', async () => {
  const c = newClient();
  await c.connect();
  const err = await adapterError(begin(c), /begin: the client could not connect/);
  assert.ok(err.cause instanceof Error);
  assert.match(err.cause.message, /already been connected/);
  await assert.rejects(c.query('SELECT 1'));
});

test('DB-2: begin with a server that does not answer rejects within connectionTimeoutMillis', async () => {
  const sockets: Socket[] = [];
  const server = createServer((s) => sockets.push(s)).listen(0);
  await new Promise((r) => server.once('listening', r));
  const port = (server.address() as { port: number }).port;
  const t0 = Date.now();
  const err = await adapterError(
    begin(newClient({ connectionString: `postgres://lexlegis:${password}@127.0.0.1:${port}/lexlegis`, connectionTimeoutMillis: 300 })),
    /begin: the client could not connect/,
  );
  assert.ok(Date.now() - t0 < 3000, `${Date.now() - t0} ms`);
  assert.ok(err.cause instanceof Error);
  for (const s of sockets) s.destroy();
  server.close();
});

test('DB-2: begin with an unknown host rejects with no password in its message', async () => {
  const err = await adapterError(
    begin(newClient({ connectionString: `postgres://lexlegis:${password}@unknown-host.invalid:5432/lexlegis` })),
    /begin: the client could not connect/,
  );
  assert.ok(err.cause instanceof Error);
});

test('DB-2: rollback twice resolves, and the handle and a lease reject afterwards with nothing sent', async () => {
  await table('t_life');
  const tx = await start();
  const lease = await tx.pool.connect();
  await lease.query('INSERT INTO t_life VALUES (1)');
  lease.release();
  const kept = await tx.pool.connect();
  kept.release();
  await tx.rollback();
  await tx.rollback();
  await adapterError(tx.pool.query('INSERT INTO t_life VALUES (2)'), /rollback\(\) was called/);
  await adapterError(tx.pool.connect(), /rollback\(\) was called/);
  assert.deepEqual(await ids('t_life'), []);
});

test('DB-2: a second rollback resolves after the first one rejected', async () => {
  const tx = await start();
  await adapterError(tx.pool.query("PREPARE TRANSACTION 'lexlegis_test'"), /ended or the connection was lost/);
  await adapterError(tx.rollback(), /rollback: the outer transaction ended/);
  await tx.rollback();
});

test('DB-2: rollback waits for the running statement, and calls that wait for the connection reject', async () => {
  await table('t_wait');
  const tx = await start();
  const lease = await tx.pool.connect();
  const sleeping = lease.query("SELECT pg_sleep(0.3), 'done' AS v");
  const waiting = adapterError(tx.pool.query('INSERT INTO t_wait VALUES (1)'), /rollback\(\) was called/);
  const queued = adapterError(lease.query('INSERT INTO t_wait VALUES (2)'), /rollback\(\) was called/);
  // Let the sleeping statement reach the server first.
  await new Promise((r) => setTimeout(r, 100));
  const rolled = tx.rollback();
  assert.equal((await sleeping).rows[0].v, 'done');
  await Promise.all([waiting, queued, rolled]);
  assert.deepEqual(await ids('t_wait'), []);
});

test('DB-2: rollback does not wait for an open lease or an open application transaction', async () => {
  await table('t_open');
  const tx = await start({ application_name: 'lexlegis-open' });
  const lease = await tx.pool.connect();
  await lease.query('BEGIN');
  await lease.query('INSERT INTO t_open VALUES (1)');
  await tx.rollback();
  assert.deepEqual(await ids('t_open'), []);
  // The client is ended: its backend is gone.
  assert.equal(await backends('lexlegis-open'), 0);
});

test('DB-2: a rollback that fails rejects and has ended the client', async () => {
  const c = newClient({ application_name: 'lexlegis-ended' });
  const tx = await begin(c);
  await adapterError(tx.pool.query("PREPARE TRANSACTION 'lexlegis_test'"), /ended or the connection was lost/);
  await adapterError(tx.rollback(), /rollback: the outer transaction ended or the connection was lost, so rows can remain/);
  await assert.rejects(c.query('SELECT 1'));
  assert.equal(await backends('lexlegis-ended'), 0);
});

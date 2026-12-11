// DB-6: the handle behaves as a pool with one connection.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adapterError, idsIn, start, table } from './db.ts';

const settled = (p: Promise<unknown>) => {
  const s = { done: false };
  p.then(
    () => (s.done = true),
    () => (s.done = true),
  );
  return s;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('DB-6: with a lease open, pool.query and pool.connect wait until it is released', async () => {
  await table('t_lease_wait');
  const tx = await start();
  const lease = await tx.pool.connect();
  const q = tx.pool.query('INSERT INTO t_lease_wait VALUES (1)');
  const second = tx.pool.connect();
  const [sq, sc] = [settled(q), settled(second)];
  await lease.query('SELECT 1');
  await sleep(100);
  assert.deepEqual([sq.done, sc.done], [false, false]);
  lease.release();
  await q;
  const l2 = await second;
  assert.deepEqual((await l2.query('SELECT id FROM t_lease_wait')).rows, [{ id: 1 }]);
  l2.release();
  await tx.rollback();
});

test('DB-6: statements started together run one after another, each with its own guard and result', async () => {
  await table('t_all');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_all VALUES (1)');
  const results = await Promise.allSettled([2, 1, 3, 1, 4].map((id) => tx.pool.query('INSERT INTO t_all VALUES ($1) RETURNING id', [id])));
  assert.deepEqual(
    results.map((r) => (r.status === 'fulfilled' ? r.value.rows[0].id : (r.reason as { code: string }).code)),
    [2, '23505', 3, '23505', 4],
  );
  assert.deepEqual(await idsIn(tx, 't_all'), [1, 2, 3, 4]);
  await tx.rollback();
});

test('DB-6: a call that waits 10 seconds for the connection rejects, and it is not an escape', async () => {
  const tx = await start();
  const lease = await tx.pool.connect();
  await lease.query('BEGIN');
  const t0 = Date.now();
  await adapterError(tx.pool.query('SELECT 1'), /waited 10 seconds for the connection: a lease or an application transaction holds it/);
  const waited = Date.now() - t0;
  assert.ok(waited >= 9900, `${waited} ms`);
  assert.ok(waited < 12000, `${waited} ms`);
  await lease.query('COMMIT');
  lease.release();
  await tx.pool.query('SELECT 1');
  await tx.rollback();
});

test('DB-6: a pool.query that waits more than 10 seconds behind other pool.query calls still runs', async () => {
  const tx = await start();
  try {
    const slow = tx.pool.query('SELECT pg_sleep(11)');
    const next = await tx.pool.query('SELECT 2 AS n');
    await slow;
    assert.deepEqual(next.rows, [{ n: 2 }]);
  } finally {
    await tx.rollback();
  }
});

test('DB-6: release twice throws, and query after release rejects', async () => {
  const tx = await start();
  const lease = await tx.pool.connect();
  lease.release();
  assert.throws(() => lease.release(), /^Error: lexlegis\/pg: release: the lease was released already/);
  await adapterError(lease.query('SELECT 1'), /lease\.query: the lease was released/);
  await tx.rollback();
});

test('DB-6: a config object with values, name, rowMode and types goes to pg unchanged', async () => {
  const tx = await start();
  const config = { text: 'SELECT $1::int AS a, 2 AS b', values: [1], name: 'two_columns', rowMode: 'array' as const };
  assert.deepEqual((await tx.pool.query(config)).rows, [[1, 2]]);
  assert.deepEqual((await tx.pool.query(config)).rows, [[1, 2]]);
  const types = { getTypeParser: () => (v: string) => `typed ${v}` };
  assert.deepEqual((await tx.pool.query({ text: 'SELECT 7 AS a', types } as never)).rows, [{ a: 'typed 7' }]);
  await tx.rollback();
});

test('DB-6: a text with several statements resolves with the array that pg gives', async () => {
  const tx = await start();
  const r = (await tx.pool.query('SELECT 1 AS a; SELECT 2 AS b')) as unknown as { rows: unknown[] }[];
  assert.ok(Array.isArray(r));
  assert.deepEqual(r.map((x) => x.rows), [[{ a: 1 }], [{ b: 2 }]]);
  await tx.rollback();
});

test('DB-6: callbacks, Submittables and pool.connect with a callback are refused', async () => {
  const tx = await start();
  const cb = () => {};
  assert.throws(() => (tx.pool.query as (...a: unknown[]) => unknown)('SELECT 1', cb), /pool\.query with a callback is not supported/);
  assert.throws(() => (tx.pool.query as (...a: unknown[]) => unknown)('SELECT 1', [], cb), /pool\.query with a callback is not supported/);
  assert.throws(() => tx.pool.query({ text: 'SELECT 1', submit() {} } as never), /Submittable, such as pg-cursor or pg-query-stream, is not supported/);
  assert.throws(() => (tx.pool.connect as (...a: unknown[]) => unknown)(cb), /pool\.connect with a callback is not supported/);
  const lease = await tx.pool.connect();
  assert.throws(() => (lease.query as (...a: unknown[]) => unknown)('SELECT 1', cb), /lease\.query with a callback is not supported/);
  lease.release();
  await tx.pool.query('SELECT 1');
  await tx.rollback();
});

test('DB-6 (Next): pool.on returns the handle and emits nothing', async () => {
  const tx = await start();
  let calls = 0;
  assert.equal(tx.pool.on('error', () => calls++), tx.pool);
  assert.equal(tx.pool.on('connect', () => calls++), tx.pool);
  await tx.pool.query('SELECT 1');
  await tx.rollback();
  assert.equal(calls, 0);
});

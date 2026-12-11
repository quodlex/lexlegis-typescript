// DB-4: a failed statement outside an application transaction does not stop the run.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import type { PgPool } from '../../src/pg.ts';
import { idsIn, start, table } from './db.ts';

test('DB-4: a duplicate key in each query form gives the pg error unchanged, and the run goes on', async () => {
  await table('t_guard');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_guard VALUES (1)');
  const forms = (q: Pick<PgPool, 'query'>): [string, () => Promise<unknown>][] => [
    ['text', () => q.query('INSERT INTO t_guard VALUES (1)')],
    ['values', () => q.query('INSERT INTO t_guard VALUES ($1)', [1])],
    ['config', () => q.query({ text: 'INSERT INTO t_guard VALUES ($1)', values: [1] })],
  ];
  let next = 2;
  const check = async (q: Pick<PgPool, 'query'>, where: string) => {
    for (const [form, run] of forms(q)) {
      const err = await run().then(
        () => assert.fail(`${where} ${form} resolved`),
        (e: unknown) => e,
      );
      assert.ok(err instanceof pg.DatabaseError, `${where} ${form}`);
      assert.equal(err.code, '23505');
      assert.equal(err.constraint, 't_guard_pkey');
      await q.query('INSERT INTO t_guard VALUES ($1)', [next++]);
    }
  };
  await check(tx.pool, 'pool');
  const lease = await tx.pool.connect();
  await check(lease, 'lease');
  lease.release();
  assert.deepEqual(await idsIn(tx, 't_guard'), [1, 2, 3, 4, 5, 6, 7]);
  await tx.rollback();
});

test('DB-4: INSERT ... RETURNING keeps its write', async () => {
  await table('t_returning');
  const tx = await start();
  const r = await tx.pool.query("INSERT INTO t_returning VALUES (1, 'a') RETURNING v");
  assert.deepEqual(r.rows, [{ v: 'a' }]);
  assert.deepEqual(await idsIn(tx, 't_returning'), [1]);
  await tx.rollback();
});

test('DB-4: a statement that statement_timeout cancels: the next statement works and rollback resolves', async () => {
  await table('t_timeout');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_timeout VALUES (1)');
  await tx.pool.query('SET statement_timeout = 100');
  await assert.rejects(tx.pool.query('SELECT pg_sleep(2)'), { code: '57014' });
  await tx.pool.query('SET statement_timeout = 0');
  await tx.pool.query('INSERT INTO t_timeout VALUES (2)');
  assert.deepEqual(await idsIn(tx, 't_timeout'), [1, 2]);
  await tx.rollback();
});

test('DB-4: a failed statement in a text with several statements undoes the whole text', async () => {
  await table('t_multi');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_multi VALUES (1)');
  await assert.rejects(tx.pool.query('INSERT INTO t_multi VALUES (10); INSERT INTO t_multi VALUES (11); INSERT INTO t_multi VALUES (1)'), { code: '23505' });
  assert.deepEqual(await idsIn(tx, 't_multi'), [1]);
  await tx.rollback();
});

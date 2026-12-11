// DB-1: the rows of each run are rolled back.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expectExit, outLines, recordOf, runRunner } from '../helpers/project.ts';
import { adapterError, dbProject, dbUrl, ids, idsIn, newClient, start, table } from './db.ts';
import { begin } from '../../src/pg.ts';

test('DB-1: laws that pass, fail a check and throw in a check leave no row, and every run starts from the same rows', async () => {
  for (const t of ['stock_pass', 'stock_fail', 'stock_throw']) await table(t);
  const r = await runRunner(dbProject('rollback', 'node'), { env: { DATABASE_URL: dbUrl, LEXLEGIS_SEED: '1' } });
  expectExit(r, 1);
  const pass = recordOf(r, 'stock_pass');
  assert.deepEqual([pass.state, pass.runs], ['passed', 20]);
  const fail = recordOf(r, 'stock_fail');
  assert.deepEqual([fail.state, fail.reason], ['failed', 'check']);
  const thrown = recordOf(r, 'stock_throw');
  assert.deepEqual([thrown.state, thrown.reason, thrown.message], ['failed', 'error', 'check: Error: check threw']);
  for (const t of ['stock_pass', 'stock_fail', 'stock_throw']) assert.deepEqual(await ids(t), [], t);
});

test('DB-1: search, repeat, shrink and replay runs see no earlier row', async () => {
  for (const t of ['stock_pass', 'stock_fail', 'stock_throw']) await table(t);
  const env = { DATABASE_URL: dbUrl, LEXLEGIS_SEED: '1' };
  const one = await runRunner(dbProject('rollback', 'node'), { env });
  const two = await runRunner(dbProject('rollback', 'node'), { env });
  for (const r of [one, two]) {
    expectExit(r, 1);
    for (const [law, t] of [['stock_fail', 'stock_fail'], ['stock_throw', 'stock_throw']]) {
      const rec = recordOf(r, law);
      const rows = outLines(r, `rows-${t}`);
      // Every run, also the repeat and each candidate, started with no row.
      assert.equal(rows.length, rec.runs, law);
      assert.ok(rows.every((n) => n === '0'), `${law}: ${rows.join(',')}`);
    }
  }
  // The replay gives the same failures.
  for (const law of ['stock_fail', 'stock_throw']) {
    const [a, b] = [recordOf(one, law), recordOf(two, law)];
    assert.deepEqual([b.reason, b.message, b.steps, b.runs], [a.reason, a.message, a.steps, a.runs], law);
  }
  for (const t of ['stock_pass', 'stock_fail', 'stock_throw']) assert.deepEqual(await ids(t), [], t);
});

test('DB-1: the pool, a lease and Promise.all all use the one connection of the client', async () => {
  const tx = await start();
  const pid = async (q: () => Promise<{ rows: { pid: number }[] }>) => (await q()).rows[0].pid;
  const one = await pid(() => tx.pool.query('SELECT pg_backend_pid() AS pid'));
  const lease = await tx.pool.connect();
  const two = await pid(() => lease.query('SELECT pg_backend_pid() AS pid'));
  lease.release();
  const all = await Promise.all([1, 2, 3].map(() => pid(() => tx.pool.query('SELECT pg_backend_pid() AS pid'))));
  assert.deepEqual(new Set([one, two, ...all]).size, 1);
  await tx.rollback();
});

test('DB-1: after pool.end() a statement fails, and rollback still restores the rows', async () => {
  await table('t_end');
  const tx = await start();
  await tx.pool.query('INSERT INTO t_end VALUES (1)');
  await tx.pool.end();
  await adapterError(tx.pool.query('INSERT INTO t_end VALUES (2)'), /pool\.end\(\) was called/);
  await adapterError(tx.pool.connect(), /pool\.end\(\) was called/);
  await tx.rollback();
  assert.deepEqual(await ids('t_end'), []);
});

test('DB-1: two Tx values with Promise.allSettled: one rollback fails, the other still restores its rows', async () => {
  await table('t_two_a');
  await table('t_two_b');
  const a = await begin(newClient());
  const b = await begin(newClient());
  await b.pool.query('INSERT INTO t_two_b VALUES (1)');
  assert.deepEqual(await idsIn(b, 't_two_b'), [1]);
  // An escape: the failed statement ends the outer transaction of a.
  await a.pool.query('INSERT INTO t_two_a VALUES (1)');
  await adapterError(a.pool.query("PREPARE TRANSACTION 'lexlegis_test'"), /ended or the connection was lost/);
  const [ra, rb] = await Promise.allSettled([a.rollback(), b.rollback()]);
  assert.equal(ra.status, 'rejected');
  assert.equal(rb.status, 'fulfilled');
  assert.deepEqual(await ids('t_two_b'), []);
  assert.deepEqual(await ids('t_two_a'), []);
});

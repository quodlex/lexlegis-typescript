// DB-5 cases that depend on the test runner.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expectExit, recordOf, runCommand, runRunner, type Runner } from '../helpers/project.ts';
import { dbProject, dbUrl } from './db.ts';

export function escapeRunner(runner: Runner): void {
  test(`DB-5: a terminated connection does not end the test process, and rollback rejects, under ${runner}`, async () => {
    const r = await runRunner(dbProject('escape', runner), { env: { DATABASE_URL: dbUrl, LEXLEGIS_SEED: '1' } });
    assert.notEqual(r.code, 0);
    const rec = recordOf(r, 'terminated');
    assert.equal(rec.state, 'did not run');
    assert.match(rec.cause ?? '', /law terminated, afterRun, run 1: Error: lexlegis\/pg: rollback: the outer transaction ended or the connection was lost, so rows can remain/);
    // The run itself failed first, at the statement after the termination.
    assert.equal(rec.reason, 'error');
    assert.match(rec.message ?? '', /lexlegis\/pg: /);
    const out = r.stdout + r.stderr;
    assert.ok(!/Unhandled 'error' event|Unhandled error/i.test(out), out);
  });

  test(`DB-5: an escape exits with 2 under the command, and the law is not shown as passed, under ${runner}`, async () => {
    const r = await runCommand(dbProject('escape', runner), [`--runner=${runner}`], { env: { DATABASE_URL: dbUrl, LEXLEGIS_SEED: '1' } });
    expectExit(r, 2);
    assert.ok(r.stderr.includes('lexlegis: law terminated did not run: '), r.stderr);
    assert.ok(r.stderr.includes('lexlegis/pg: rollback: the outer transaction ended or the connection was lost'), r.stderr);
    assert.ok(!/^PASSED terminated/m.test(r.stdout), r.stdout);
  });
}

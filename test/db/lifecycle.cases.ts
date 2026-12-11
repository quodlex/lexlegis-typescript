// DB-2 cases that depend on the test runner.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expectExit, recordOf, runCommand, runRunner, type Runner } from '../helpers/project.ts';
import { dbProject, password } from './db.ts';

export function lifecycleRunner(runner: Runner): void {
  test(`DB-2: begin that rejects in beforeRun is a hook failure with the lexlegis/pg error and no password, under ${runner}`, async () => {
    const bad = `postgres://lexlegis:${password}@unknown-host.invalid:5432/lexlegis`;
    const r = await runRunner(dbProject('lifecycle', runner), { env: { BAD_URL: bad } });
    assert.notEqual(r.code, 0);
    const rec = recordOf(r, 'unreachable');
    assert.equal(rec.state, 'did not run');
    assert.match(rec.cause ?? '', /law unreachable, beforeRun, run 1: Error: lexlegis\/pg: begin: the client could not connect/);
    const all = `${r.stdout}${r.stderr}${JSON.stringify(r.records)}`;
    assert.ok(all.includes('lexlegis/pg: begin'), all);
    assert.ok(!all.includes(password), all);
  });

  test(`DB-2: begin that rejects exits with 2 under the command, under ${runner}`, async () => {
    const bad = `postgres://lexlegis:${password}@unknown-host.invalid:5432/lexlegis`;
    const r = await runCommand(dbProject('lifecycle', runner), [`--runner=${runner}`], { env: { BAD_URL: bad } });
    expectExit(r, 2);
    assert.ok(r.stderr.includes('lexlegis: law unreachable did not run: '), r.stderr);
    assert.ok(r.stderr.includes('lexlegis/pg: begin: the client could not connect'), r.stderr);
    assert.ok(!`${r.stdout}${r.stderr}`.includes(password));
  });
}

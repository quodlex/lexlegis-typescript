import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LawRecord } from '../src/record.ts';
import { copyFixture, expectExit, outLines, recordOf, runRunner, type Project, type RunResult, type Runner } from './helpers/project.ts';

// Integration cases of the reporting PRD that need no command (plan 06). Each runs test/fixtures/rp/<case>/ under one runner.

const output = (r: RunResult) => `${r.stdout}\n${r.stderr}`;
const has = (r: RunResult, text: string) => assert.ok(output(r).includes(text), `output lacks ${JSON.stringify(text)}\n${output(r)}`);
const factoryCalls = (r: RunResult, law: string) => outLines(r, `factory-${law}`).length;

/** A report directory that the test controls, and the records in it. */
function ownDir(p: Project): string {
  const dir = join(p.dir, 'own-reports');
  mkdirSync(dir);
  return dir;
}
const recordsIn = (dir: string): LawRecord[] =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as LawRecord);

export function rpPlainRunner(runner: Runner): void {
  const plain = 'laws/plain.test.ts';

  test(`RP-1: the failure block under ${runner}, and a passing law prints nothing`, async () => {
    const p = copyFixture('rp/plain-runner', runner);
    const r = await runRunner(p, { files: [plain], env: { LEXLEGIS_SEED: '1' } });
    expectExit(r, 1);
    const fails = recordOf(r, 'fails');
    assert.deepEqual([fails.state, fails.reason, fails.message, fails.seed], ['failed', 'check', 'balance is -1', '1']);
    assert.deepEqual(fails.steps, [{ action: 'withdraw', input: { amount: '101' }, rejected: false }]);
    assert.match(output(r), new RegExp(`FAILED fails \\(check\\), seed 1, ${fails.runs} runs\\n`));
    assert.match(output(r), /^\s*balance is -1$/m);
    assert.match(output(r), /^\s*1\. withdraw\(amount: 101\)$/m);
    assert.match(output(r), /^\s*replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=fails$/m);
    // The test name is the law name.
    assert.match(output(r), runner === 'node' ? /(✖|not ok \d+ -) fails/ : /plain\.test\.ts > fails/);

    const quiet = await runRunner(copyFixture('rp/plain-runner', runner), { files: ['laws/quiet.test.ts'], env: { LEXLEGIS_REPORT_DIR: '' } });
    expectExit(quiet, 0);
    assert.doesNotMatch(output(quiet), /seed|lexlegis:|LEXLEGIS|PASSED/);
    assert.equal(recordOf(r, 'passes').state, 'passed');
  });

  test(`RP-1, RP-6: input values and messages in the failure text under ${runner}`, async () => {
    const p = copyFixture('rp/plain-runner', runner);
    const r = await runRunner(p, { files: ['laws/mapping.test.ts'], env: { LEXLEGIS_SEED: '1' } });
    expectExit(r, 1);
    const rec = recordOf(r, 'mapping');
    assert.equal(rec.message, 'line one\nline \u001b two');
    assert.ok(rec.steps);
    const input = rec.steps[0].input;
    // The value before the call, not the array that the action changed.
    assert.equal(input.list, '[1,2]');
    // The exact digits of a bigint, which JSON.parse would change.
    assert.ok(input.v.includes('"big":9223372036854775807,'), input.v);
    let deep: unknown = '[deep]';
    for (let i = 0; i < 9; i++) deep = [deep];
    assert.deepEqual(JSON.parse(input.v.replace('9223372036854775807', '"BIG"')), {
      null: null, bool: true, text: '<a&b>', esc: 'a\u001bb\u202ec', lone: 'x\ud800', zero: 0, big: 'BIG',
      nan: 'NaN', inf: 'Infinity', ninf: '-Infinity', undef: 'undefined', arr: [1, [2]], date: '[object Date]',
      map: '[object Map]', point: '[object Point]', fn: '[function]', sym: '[symbol]',
      cyclic: { name: 'c', self: '[cycle]' }, deep, getter: { boom: '[unreadable]' },
      tricky: { toJSON: '[function]', toString: '[function]' }, noProto: { a: 1 },
    });
    assert.deepEqual(outLines(r, 'called'), [], 'no toJSON or toString call');

    // The failure text shows the same encoding, escaped, with each message line indented.
    for (const part of ['"text":"<a&b>"', '"esc":"a\\u001bb\\u202ec"', '"lone":"x\\ud800"', '"big":9223372036854775807,', '"zero":0,', ', list: [1,2])']) {
      has(r, part);
    }
    assert.match(output(r), /^\s+line one$/m);
    assert.match(output(r), /^\s+line \\x1b two$/m);
    assert.ok(!output(r).includes('\u001b'), 'no raw control or format character');
    assert.ok(!output(r).includes('\u202e'), 'no raw control or format character');
  });

  test(`RP-1: no report directory, so no record and LEXLEGIS_LAW is ignored, under ${runner}`, async () => {
    const p = copyFixture('rp/plain-runner', runner);
    const r = await runRunner(p, { files: [plain], env: { LEXLEGIS_REPORT_DIR: '', LEXLEGIS_LAW: 'other', LEXLEGIS_SEED: '1' } });
    expectExit(r, 1);
    assert.deepEqual(r.records, []);
    assert.ok(factoryCalls(r, 'passes') > 2, 'the law ran');
    has(r, 'balance is -1');
  });

  test(`RP-1: a configuration error does not run the law under ${runner}`, async () => {
    const p = copyFixture('rp/plain-runner', runner);
    const r = await runRunner(p, { files: [plain], env: { LEXLEGIS_SEED: '-1' } });
    expectExit(r, 1);
    const message = 'lexlegis: configuration error: law passes: LEXLEGIS_SEED is "-1", want ASCII digits only, a whole number from 0 to 9223372036854775807';
    const rec = recordOf(r, 'passes');
    assert.deepEqual([rec.state, rec.cause, rec.seed], ['did not run', message, undefined]);
    has(r, message);
    assert.equal(factoryCalls(r, 'passes'), 1, 'registration only');
    assert.equal(recordOf(r, 'fails').state, 'did not run');
  });

  test(`RP-1: record errors fail the test with the cause and the law under ${runner}`, async () => {
    // A path where the record cannot be created.
    const p = copyFixture('rp/plain-runner', runner);
    const missing = await runRunner(p, { files: [plain], env: { LEXLEGIS_REPORT_DIR: join(p.dir, 'missing', 'dir') } });
    expectExit(missing, 1);
    has(missing, 'lexlegis: record error: law passes: Error: ENOENT');
    assert.equal(factoryCalls(missing, 'passes'), 1, 'no run started');

    // The directory disappears while the law runs.
    const gone = ownDir(p);
    const vanish = await runRunner(p, { files: ['laws/vanish.test.ts'], env: { LEXLEGIS_REPORT_DIR: gone } });
    expectExit(vanish, 1);
    has(vanish, 'lexlegis: record error: law vanish: Error: ENOENT');

    // The final record cannot be written after the law failed: the runner output keeps the failure.
    const failing = await runRunner(p, { files: ['laws/vanish-fails.test.ts'], env: { LEXLEGIS_REPORT_DIR: ownDir(p), LEXLEGIS_SEED: '1' } });
    expectExit(failing, 1);
    has(failing, 'lexlegis: record error: law vanish_fails: Error: ENOENT');
    has(failing, 'FAILED vanish_fails (check), seed 1');

    // The stop path is a symbolic link to itself, so lawTest cannot tell if the stop file exists.
    const q = copyFixture('rp/plain-runner', runner);
    const loop = ownDir(q);
    symlinkSync('stop', join(loop, 'stop'));
    const looped = await runRunner(q, { files: [plain], env: { LEXLEGIS_REPORT_DIR: loop } });
    expectExit(looped, 1);
    has(looped, 'lexlegis: record error: law passes: Error: ELOOP');
    assert.equal(factoryCalls(looped, 'passes'), 1, 'the law did not run');
    assert.deepEqual(
      recordsIn(loop).map((x) => x.state),
      ['started', 'started'],
    );
  });

  test(`RP-1, HK-5: a law that finds the stop file does not run under ${runner}`, async () => {
    const p = copyFixture('rp/plain-runner', runner);
    const dir = ownDir(p);
    writeFileSync(join(dir, 'stop'), 'other_law');
    const r = await runRunner(p, { files: [plain], env: { LEXLEGIS_REPORT_DIR: dir } });
    expectExit(r, 1);
    const records = recordsIn(dir);
    assert.deepEqual(
      records.map((x) => [x.law, x.state, x.cause, x.seed]).sort(),
      [
        ['fails', 'did not run', 'lexlegis: law fails did not run: law other_law had a hook failure', undefined],
        ['passes', 'did not run', 'lexlegis: law passes did not run: law other_law had a hook failure', undefined],
      ],
    );
    assert.equal(factoryCalls(r, 'passes'), 1, 'no factory call after registration');
    has(r, 'law other_law had a hook failure');
  });
}

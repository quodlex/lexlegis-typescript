import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { LawRecord } from '../src/record.ts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { copyFixture, expectExit, lawFiles, outLines, recordOf, runCommand, runCommandJson, runRunner, type RunResult, type Runner } from './helpers/project.ts';

// Integration cases of the execution PRD (plan 03). Each runs the fixtures of test/fixtures/ex/<case>/ under one runner.

async function runAll(fixture: string, runner: Runner, seed = '1'): Promise<RunResult> {
  const p = copyFixture(`ex/${fixture}`, runner);
  return runRunner(p, { files: lawFiles(p), env: { LEXLEGIS_SEED: seed } });
}

const output = (r: RunResult) => `${r.stdout}\n${r.stderr}`;

/** The law failed with `reason`, `message` and the actions of `steps` (with `!` for a rejected step). */
function failed(r: RunResult, law: string, reason: string, message: string | RegExp, steps?: string[]): LawRecord {
  const rec = recordOf(r, law);
  assert.deepEqual([rec.state, rec.reason], ['failed', reason], JSON.stringify(rec));
  if (typeof message === 'string') assert.equal(rec.message, message);
  else assert.match(rec.message ?? '', message);
  if (steps) assert.deepEqual(rec.steps?.map((s) => `${s.action}${s.rejected ? '!' : ''}`), steps);
  return rec;
}

/**
 * A conformance case through the command (plan 06): `law` alone gives exit code 1 and a failed JSON entry with
 * `reason` and the actions of `steps` (with `!` for a rejected step), or exit code 0 and a passed entry.
 */
async function viaCommand(fixture: string, runner: Runner, law: string, reason?: string, steps?: string[]): Promise<void> {
  const r = await runCommandJson(copyFixture(`ex/${fixture}`, runner), [`--law=${law}`]);
  expectExit(r, reason ? 1 : 0);
  assert.equal(r.report?.laws.length, 1, r.stdout);
  const entry = r.report?.laws[0];
  assert.deepEqual([entry?.name, entry?.status, entry?.reason], [law, reason ? 'failed' : 'passed', reason]);
  if (steps) assert.deepEqual(entry?.steps?.map((s) => `${s.action}${s.rejected ? '!' : ''}`), steps);
}

const passed = (r: RunResult, law: string) => assert.equal(recordOf(r, law).state, 'passed', JSON.stringify(recordOf(r, law)));

export function exGenerators(runner: Runner): void {
  test(`EX-1: generated input under ${runner}`, async () => {
    const r = await runAll('generators', runner);
    expectExit(r, 1);
    passed(r, 'values');
    const ints = outLines(r, 'int');
    assert.ok(!ints.includes('-0'));
    assert.deepEqual([...new Set(ints.map(Number))].sort((a, b) => a - b), [-3, -2, -1, 0, 1, 2, 3]);
    const wide = outLines(r, 'wide').map(Number);
    assert.ok(wide.every((n) => Number.isSafeInteger(n)));
    assert.ok(wide.some((n) => n < 0));
    assert.ok(wide.some((n) => n > 0));
    assert.deepEqual([...new Set(outLines(r, 'bool'))].sort(), ['false', 'true']);
    const strings = outLines(r, 'str').map((l) => JSON.parse(l) as string);
    assert.ok(strings.every((s) => [...s].length <= 32 && s.isWellFormed()));
    assert.ok(strings.includes(''));
    assert.ok(strings.some((s) => /^[ -~]+$/.test(s)), 'printable ASCII');
    assert.ok(strings.some((s) => [...s].some((ch) => ch.charCodeAt(0) > 0x7f)), 'outside ASCII');
    assert.ok(strings.some((s) => [...s].some((ch) => (ch.codePointAt(0) ?? 0) > 0xffff)), 'outside the Basic Multilingual Plane');
    assert.ok(strings.some((s) => [...s].some((ch) => ch.charCodeAt(0) < 0x20)), 'a control character');
    // The same entries, also undefined, null and a function, and none added after Gen.choice.
    assert.deepEqual([...new Set(outLines(r, 'pick'))].sort(), ['0', '1', '2', '3']);
    // The steps keep the value that was drawn, not the change that the call made to its argument object.
    failed(r, 'mutate', 'check', 'fails after one call on purpose', ['mutate']);
    assert.match(output(r), /1\. mutate\(n: 7\)/);
    assert.doesNotMatch(output(r), /n: 999/); // not a bare 999: a duration in the output can hold those digits
  });
}

export function exSpecialValues(runner: Runner): void {
  test(`EX-2: special values under ${runner}`, async () => {
    const r = await runAll('special-values', runner);
    expectExit(r, 0);
    passed(r, 'special');
    const wide = new Set(outLines(r, 'wide').map(Number));
    for (const v of [-1000000, 0, 1000000]) assert.ok(wide.has(v), String(v));
    assert.ok(wide.size > 3);
    const nozero = new Set(outLines(r, 'nozero').map(Number));
    assert.ok(!nozero.has(0));
    assert.ok(nozero.has(5));
    assert.ok(nozero.has(10));
    const zerobound = new Set(outLines(r, 'zerobound').map(Number));
    assert.ok(zerobound.has(0));
    assert.ok(zerobound.has(1000));
  });
}

export function exSequence(runner: Runner): void {
  test(`EX-3: sequences from available actions under ${runner}`, async () => {
    const r = await runAll('sequence', runner);
    expectExit(r, 1);
    passed(r, 'order');
    const orders = outLines(r, 'order').join(' ');
    for (const pair of ['ab', 'ba']) assert.ok(orders.includes(pair), pair);
    assert.ok(orders.includes('aa') || orders.includes('bb'), 'one action twice in a row');
    // Conditions first in declared order, then the lists of the actions whose condition is true.
    assert.deepEqual(outLines(r, 'eval'), ['cond p', 'cond q', 'list p', 'list r']);
    passed(r, 'ends');
    assert.equal(outLines(r, 'once').length, 5, 'each run ends when no action is available');
    failed(r, 'condition_throws', 'error', 'condition "boom": Error: cond boom', []);
    failed(r, 'choice_throws', 'error', 'choice "boom": Error: list boom', []);
    const stops = recordOf(r, 'stops');
    assert.equal(stops.state, 'did not run');
    assert.match(stops.cause ?? '', /law stops, action a: the condition returned 1/);
    assert.deepEqual(outLines(r, 'stops'), [], 'no further condition after a wrong one');
  });
}

export function exSearch(runner: Runner): void {
  test(`EX-4: many fresh runs, with a check after each call, under ${runner}`, async () => {
    const r = await runAll('search', runner);
    expectExit(r, 1);
    passed(r, 'default');
    assert.equal(recordOf(r, 'default').runs, 500);
    assert.equal(outLines(r, 'full').length, 500, '500 runs of 20 steps');
    // Registration and test start, then one run with its hooks (unit 04.1).
    assert.deepEqual(outLines(r, 'order'), [
      'factory', 'factory', 'rejections',
      'factory', 'beforeRun', 'given', 'actions', 'rejections', 'check', 'go', 'check', 'afterRun',
    ]);
    passed(r, 'async');
    passed(r, 'fresh');
    assert.equal(outLines(r, 'checks').length, 4, 'a run of three steps checks four times');
    failed(r, 'setup_fails', 'check', 'broken after the setup', []);
    assert.deepEqual(outLines(r, 'setup-fails'), [], 'no action ran');
    failed(r, 'repair', 'check', 'n is 2', ['inc', 'inc']);
    passed(r, 'second_file');
  });
}

export function exLimits(runner: Runner): void {
  test(`EX-5: limits under ${runner}`, async () => {
    const r = await runAll('limits', runner);
    expectExit(r, 1);
    assert.equal(recordOf(r, 'small').runs, 3);
    assert.equal(outLines(r, 'small').length, 6, '3 runs of 2 steps');
    assert.equal(recordOf(r, 'base_runs').runs, 4);
    assert.equal(recordOf(r, 'field_limit').runs, 2, 'a field that given sets has no effect');
    // No hook for a factory that throws in the call for a run (unit 04.1).
    assert.equal(recordOf(r, 'factory_throws').state, 'did not run');
    assert.deepEqual(outLines(r, 'hooks'), []);
  });
}

export function exRejections(runner: Runner): void {
  test(`EX-6: rejections, and the Check after rejection case, under ${runner}`, async () => {
    const r = await runAll('rejections', runner);
    expectExit(r, 1);
    passed(r, 'subclass');
    failed(r, 'count', 'vacuous', /action reject: always rejected \(Rejection: always\)/, []);
    assert.equal(outLines(r, 'count').length, 5, 'a rejected step counts toward maxActions');
    failed(r, 'no_rejections', 'error', 'action "go": Rejection: no', ['go']);
    failed(r, 'string', 'error', 'action "go": string: text', ['go']);
    failed(r, 'cause', 'error', 'action "go": Error: wrap', ['go']);
    failed(r, 'aggregate', 'error', 'action "go": AggregateError: many', ['go']);
    const broken = failed(r, 'has_instance_throws', 'error', 'action "go": Error: hasInstance boom', ['go']);
    // One check after the setup of each run, and none after the step.
    assert.equal(outLines(r, 'checks-HasInstanceThrowsLaw').length, broken.runs);
    failed(r, 'given_throws_entry', 'error', 'setup: Rejection: from given', []);
    failed(r, 'check_throws_entry', 'error', 'check: Rejection: from check', []);
    failed(r, 'check_after_rejection', 'check', 'flag is set', ['break!']);
  });

  test(`EX-6: the Check after rejection case through the command under ${runner}`, async () => {
    await viaCommand('rejections', runner, 'check_after_rejection', 'check', ['break!']);
  });
}

export function exErrors(runner: Runner): void {
  test(`EX-7: unexpected errors, and the Unexpected error case, under ${runner}`, async () => {
    const r = await runAll('errors', runner);
    expectExit(r, 1);
    failed(r, 'unexpected_error', 'error', 'action "explode": Error: boom', ['explode']);
    failed(r, 'custom_class', 'error', 'action "withdraw": InvalidAmount: too much', ['withdraw']);
    failed(r, 'string_throw', 'error', 'action "explode": string: boom', ['explode']);
    failed(r, 'null_throw', 'error', 'action "explode": object: null', ['explode']);
    failed(r, 'unshowable', 'error', 'action "explode": object: (value cannot be shown)', ['explode']);
    failed(r, 'reject_undefined', 'error', 'action "explode": undefined: undefined', ['explode']);
    failed(r, 'assert_in_action', 'error', /^action "go": AssertionError: one is not two/, ['go']);
    failed(r, 'given_error', 'error', 'setup: Error: given boom', []);
    failed(r, 'actions_error', 'error', 'actions: TypeError: actions boom', []);
  });

  test(`EX-7: the Unexpected error case through the command under ${runner}`, async () => {
    await viaCommand('errors', runner, 'unexpected_error', 'error', ['explode']);
  });
}

export function exOutside(runner: Runner): void {
  test(`EX-8: failures inside and outside the law under ${runner}`, async () => {
    const r = await runAll('outside', runner);
    expectExit(r, 1);
    failed(r, 'verify_then_throw', 'error', 'check: Error: after verify', []);
    // The library does not see the timer.
    passed(r, 'timer');
    if (runner === 'node') {
      // The child process ends: the record stays started, with the seed (unit 06.1).
      const exit = recordOf(r, 'exit');
      assert.deepEqual([exit.state, exit.seed], ['started', '1']);
    } else {
      failed(r, 'exit', 'error', /^action "leave": Error: process.exit unexpectedly called/, ['leave']);
    }
  });
  exOutsideCommand(runner);
}

function exOutsideCommand(runner: Runner): void {
  test(`EX-8: exit code 2 under the command for a timer throw, a forced exit and a hang, under ${runner}`, async () => {
    const p = copyFixture('ex/outside', runner);
    const r = await runCommandJson(p);
    expectExit(r, 2);
    assert.equal(r.report, undefined);
    if (runner === 'node') {
      assert.ok(r.stderr.includes('the law file laws/timer.test.ts failed to load, or the runner reported an error outside a test'), r.stderr);
      assert.ok(r.stderr.includes('law exit did not finish, seed 1'), r.stderr);
    } else {
      assert.ok(r.stderr.includes('the runner reported an error outside a test'), r.stderr);
      assert.ok(r.stderr.includes('late timer'), r.stderr);
      // Vitest throws from process.exit, so the law failed with reason error.
      assert.match(r.stdout, /^FAILED exit \(error\), seed 1/m);
    }
    // An action whose promise never settles, while a timer keeps the process alive: the time limit stops it.
    writeFileSync(
      join(p.dir, 'laws', 'hang.test.ts'),
      `import { action } from '@quodlex/lexlegis';\nimport { lawTest } from '@quodlex/lexlegis/${runner}';\nimport { OkLaw } from './base.ts';\n` +
        "class HangLaw extends OkLaw {\n  override actions() {\n    return [action('hang', {}, () => { setInterval(() => {}, 1000); return new Promise(() => {}); })];\n  }\n}\n" +
        'lawTest(() => new HangLaw());\n',
    );
    const hang = await runCommand(p, [`--runner=${runner}`, '--timeout=2', '--law=hang'], { env: { LEXLEGIS_SEED: '1' } });
    expectExit(hang, 2);
    assert.ok(hang.stdout.includes('DID NOT RUN hang, seed 1\n  the time limit of 2 seconds was reached'), hang.stdout);
  });
}

export function exVerification(runner: Runner): void {
  test(`EX-9: what a verification is under ${runner}`, async () => {
    const r = await runAll('verification', runner);
    expectExit(r, 1);
    passed(r, 'verify_true');
    const continues = failed(r, 'continues', 'check', 'balance is -1', []);
    // Each run (the search run and the repeat) ran the check to its end.
    assert.equal(outLines(r, 'continues').length, continues.runs);
    failed(r, 'first_message', 'check', 'first', []);
    failed(r, 'assert_fails', 'check', 'assert message', []);
    failed(r, 'async_assert', 'check', /^async assert message/, []);
    failed(r, 'plain_assertion', 'check', 'plain object', []);
    failed(r, 'empty_assertion', 'check', 'check failed', []);
    failed(r, 'check_throws', 'error', 'check: TypeError: t', []);
    failed(r, 'late_verify', 'vacuous', /no check verified anything in any run/, []);
    failed(
      r,
      'node_assert_only',
      'vacuous',
      /Call c\.verify in check\. A passing node:assert call is not a verification\./,
      [],
    );
  });

  if (runner === 'vitest') {
    test('EX-9: expect calls in a check are verifications under vitest', async () => {
      const r = await runAll('verification-vitest', runner);
      expectExit(r, 1);
      passed(r, 'expect_only');
      passed(r, 'expect_helper');
      failed(r, 'expect_fails', 'check', /expected 1 to be 2/, []);
      failed(r, 'expect_in_actions', 'vacuous', /no check verified anything/, []);
      // A failed expect.soft throws nothing, so the law passed while Vitest failed its test.
      passed(r, 'soft');
      const soft = await runCommandJson(copyFixture('ex/verification-vitest', runner), ['--law=soft']);
      expectExit(soft, 2);
      assert.ok(soft.stderr.includes('test soft in laws/expect.test.ts failed, and no failed law record explains it'), soft.stderr);
      assert.equal(soft.report, undefined);
    });
  }
}

export function exVacuousActions(runner: Runner): void {
  test(`EX-10: a law that never accepts an action, and the Rejected action case, under ${runner}`, async () => {
    const r = await runAll('vacuous-actions', runner);
    expectExit(r, 1);
    failed(
      r,
      'rejected_action',
      'vacuous',
      'no failure was found, but the search tested too little:\n' +
        'action close: always rejected (Rejection: closed). Check its inputs, its condition and rejections().',
      [],
    );
    failed(
      r,
      'never_available',
      'vacuous',
      'no failure was found, but the search tested too little:\n' +
        'action a: never available. Check its condition and its choice functions.\n' +
        'action b: never available. Check its condition and its choice functions.',
      [],
    );
    failed(r, 'never_selected', 'vacuous', /^no failure was found.*\naction [ab]: never selected\. Raise runs\(\) or maxActions\(\)\.$/, []);
    passed(r, 'accepted_once');
    failed(
      r,
      'several',
      'vacuous',
      'no failure was found, but the search tested too little:\n' +
        'action hidden: never available. Check its condition and its choice functions.\n' +
        'action refused: always rejected (Rejection: no way). Check its inputs, its condition and rejections().',
      [],
    );
    failed(r, 'failure_wins', 'check', 'n reached 2', ['inc', 'inc']);
    // No repeat and no shrinking of a vacuous failure: runs is the number of search runs (plan 05, unit 05.3).
    const runs = Object.fromEntries(['rejected_action', 'never_available', 'never_selected', 'several'].map((l) => [l, recordOf(r, l).runs]));
    assert.deepEqual(runs, { rejected_action: 500, never_available: 3, never_selected: 1, several: 3 });
  });

  test(`EX-10: the Rejected action case through the command under ${runner}`, async () => {
    await viaCommand('vacuous-actions', runner, 'rejected_action', 'vacuous', []);
  });
}

export function exVacuousChecks(runner: Runner): void {
  test(`EX-11: a law that verifies nothing, and the No verification and Late verification cases, under ${runner}`, async () => {
    const r = await runAll('vacuous-checks', runner);
    expectExit(r, 1);
    const none = 'no check verified anything in any run. Call c.verify in check. A passing node:assert call is not a verification.';
    failed(r, 'no_verification', 'vacuous', `no failure was found, but the search tested too little:\n${none}`, []);
    passed(r, 'late_verification');
    failed(
      r,
      'both',
      'vacuous',
      'no failure was found, but the search tested too little:\n' +
        `action hidden: never available. Check its condition and its choice functions.\n${none}`,
      [],
    );
    // No repeat and no shrinking of a vacuous failure (plan 05, unit 05.3).
    assert.deepEqual([recordOf(r, 'no_verification').runs, recordOf(r, 'both').runs], [500, 3]);
  });

  test(`EX-11: the No verification and Late verification cases through the command under ${runner}`, async () => {
    await viaCommand('vacuous-checks', runner, 'no_verification', 'vacuous', []);
    await viaCommand('vacuous-checks', runner, 'late_verification');
  });
}

export function exBounds(runner: Runner): void {
  test(`EX-12: a low limit can hide a failure under ${runner}`, async () => {
    const r = await runAll('bounds', runner);
    expectExit(r, 1);
    passed(r, 'short');
    failed(r, 'long', 'check', 'n reached 3', ['inc', 'inc', 'inc']);
  });
}

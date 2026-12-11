import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LawRecord } from '../src/record.ts';
import { copyFixture, expectExit, lawFiles, outLines, recordOf, runCommandJson, runRunner, type RunResult, type Runner } from './helpers/project.ts';

// Integration cases of the replay and shrinking PRD (plan 05). Each runs the fixtures of test/fixtures/rs/<case>/.

const MAX = '9223372036854775807';
const NO_REPEAT = 'the failure did not repeat, so these are the original steps';

/** Runs every law file of the fixture. `seed` null leaves LEXLEGIS_SEED unset. */
async function runAll(fixture: string, runner: Runner, seed: string | null = '1'): Promise<RunResult> {
  const p = copyFixture(`rs/${fixture}`, runner);
  return runRunner(p, { files: lawFiles(p), env: seed === null ? {} : { LEXLEGIS_SEED: seed } });
}

const output = (r: RunResult) => `${r.stdout}\n${r.stderr}`;

/** The steps of a record as `action(value, ...)`, with each input as its JSON text. */
const steps = (rec: LawRecord) => rec.steps?.map((s) => `${s.action}(${Object.values(s.input).join(', ')})${s.rejected ? '!' : ''}`);

/** Asserts state, reason, message, steps and runs of a failed law. */
function failed(r: RunResult, law: string, want: { reason: string; message: string; steps: string[]; runs?: number }): LawRecord {
  const rec = recordOf(r, law);
  const got = { reason: rec.reason, message: rec.message, steps: steps(rec), ...(want.runs === undefined ? {} : { runs: rec.runs }) };
  assert.equal(rec.state, 'failed', JSON.stringify(rec));
  assert.deepEqual(got, want, law);
  return rec;
}

/** What a replay compares: reason, message, steps and runs. */
const result = (rec: LawRecord) => ({ state: rec.state, reason: rec.reason, message: rec.message, steps: rec.steps, runs: rec.runs });
const results = (r: RunResult) => Object.fromEntries(r.records.map((x) => [x.law, result(x)]));

export function rsSeed(runner: Runner): void {
  test(`RS-1: every execution has a seed, in the record and in the failure text, under ${runner}`, async () => {
    const [a, b] = await Promise.all([runAll('seed', runner, null), runAll('seed', runner, null)]);
    const seeds: string[] = [];
    for (const r of [a, b]) {
      expectExit(r, 1);
      assert.deepEqual(r.records.map((x) => x.state).sort(), ['failed', 'failed', 'failed', 'passed']);
      for (const rec of r.records) {
        assert.match(rec.seed ?? '', /^[0-9]+$/, JSON.stringify(rec));
        assert.ok(BigInt(rec.seed ?? '') <= BigInt(MAX));
        seeds.push(rec.seed ?? '');
        if (rec.state === 'failed') assert.ok(output(r).includes(`LEXLEGIS_SEED=${rec.seed} `), `${rec.law}\n${output(r)}`);
      }
    }
    assert.ok(new Set(seeds).size > 1, seeds.join(','));

    // A seed from a record is accepted unchanged and gives the same steps.
    const first = recordOf(a, 'seed_check');
    const again = await runAll('seed', runner, first.seed ?? '');
    assert.ok(again.records.every((x) => x.seed === first.seed));
    assert.deepEqual(result(recordOf(again, 'seed_check')), result(first));

    // The largest seed keeps every digit.
    const max = await runAll('seed', runner, MAX);
    assert.ok(max.records.every((x) => x.seed === MAX));
    assert.ok(output(max).includes(`, seed ${MAX}, `), output(max));
    assert.ok(output(max).includes(`LEXLEGIS_SEED=${MAX} `), output(max));
  });
}

export function rsBadSeed(runner: Runner): void {
  test(`RS-2: valid and invalid values of LEXLEGIS_SEED, and the Invalid seed case, under ${runner}`, async () => {
    const good = await Promise.all(['0', MAX, '007'].map((s) => runAll('seed', runner, s)));
    assert.deepEqual(good.map((r) => [...new Set(r.records.map((x) => x.seed))]), [['0'], [MAX], ['7']]);

    const bad = ['', '-1', '٥', '9223372036854775808'];
    const runs = await Promise.all(bad.map((s) => runAll('seed', runner, s)));
    runs.forEach((r, i) => {
      expectExit(r, 1);
      assert.equal(r.records.length, 4);
      for (const rec of r.records) {
        const cause = `lexlegis: configuration error: law ${rec.law}: LEXLEGIS_SEED is ${JSON.stringify(bad[i])}, want ASCII digits only, a whole number from 0 to ${MAX}`;
        assert.deepEqual([rec.state, rec.seed, rec.cause], ['did not run', undefined, cause]);
      }
      // No law ran given or a hook.
      assert.deepEqual(outLines(r, 'calls'), []);
      assert.ok(output(r).includes('LEXLEGIS_SEED is'), output(r));
    });

    // The Invalid seed case through the command: exit code 2 and no JSON file (plan 06).
    const c = await runCommandJson(copyFixture('rs/seed', runner), [], { LEXLEGIS_SEED: '-1' });
    expectExit(c, 2);
    assert.equal(c.report, undefined);
    assert.ok(c.stderr.includes('LEXLEGIS_SEED is "-1"'), c.stderr);
  });
}

/** The fixed sequence of the fixture law `fixed` with seed 1. A change needs a release note (RS-3). */
const FIXED = {
  state: 'failed',
  reason: 'check',
  message: 'sum is 100',
  runs: 146,
  steps: [
    { action: 'push', input: { n: '33', s: '"jq\\\\n"', b: 'true', c: '"x"' }, rejected: false },
    { action: 'push', input: { n: '42', s: '"AfP=MMRG #A (:4*\\"^r"', b: 'true', c: '"x"' }, rejected: false },
  ],
};

export function rsReplay(runner: Runner): void {
  test(`RS-3: replay gives the same results, also in another order, under ${runner}`, async () => {
    const [one, two] = await Promise.all([runAll('replay', runner), runAll('replay', runner)]);
    expectExit(one, 1);
    // The fixed sequence, on each Node.js version that runs this test.
    assert.deepEqual(result(recordOf(one, 'fixed')), FIXED);
    // Two replays give the same reason, message, steps and runs, also with a timer of another length in each call.
    assert.deepEqual(results(two), results(one));
    assert.equal(recordOf(one, 'timer').state, 'failed');
    // Each law uses the seed in its own stream.
    for (const law of ['twin_a', 'twin_b', 'other']) assert.deepEqual(result(recordOf(one, law)), FIXED, law);
    // A vacuous failure is vacuous again.
    assert.equal(recordOf(two, 'vacuous').reason, 'vacuous');

    // Another file order and a name filter give the same sequences.
    const p = copyFixture('rs/replay', runner);
    const env = { LEXLEGIS_SEED: '1' };
    const reversed = await runRunner(p, { files: [...lawFiles(p)].reverse(), env });
    assert.deepEqual(results(reversed), results(one));
    const filter = runner === 'node' ? ['--test-name-pattern=^twin_b$'] : ['-t', 'twin_b'];
    const only = await runRunner(p, { files: [...filter, ...lawFiles(p)], env });
    assert.deepEqual(only.records.map((x) => x.law), ['twin_b']);
    assert.deepEqual(result(recordOf(only, 'twin_b')), FIXED);

    // The command with --law gives the same sequence (plan 06, unit 06.5).
    const c = await runCommandJson(copyFixture('rs/replay', runner), ['--law=fixed']);
    expectExit(c, 1);
    const entry = c.report?.laws[0];
    assert.deepEqual(
      [c.report?.laws.length, entry?.reason, entry?.message, entry?.runs],
      [1, FIXED.reason, FIXED.message, FIXED.runs],
    );
    const decoded = FIXED.steps.map((s) => ({ ...s, input: Object.fromEntries(Object.entries(s.input).map(([k, v]) => [k, JSON.parse(v)])) }));
    assert.deepEqual(entry?.steps, decoded);
  });
}

/** RS-3: a law that uses only c.verify gives the same result under each runner. */
export function rsCrossRunner(): void {
  test('RS-3: the same seed gives the same results under node:test and Vitest', async () => {
    const [node, vitest] = await Promise.all([runAll('replay', 'node'), runAll('replay', 'vitest')]);
    assert.deepEqual(results(vitest), results(node));
    assert.equal(Object.keys(results(node)).length, 6);
  });
}

/** RS-3: the replay guide states each point of the PRD list. */
export function rsGuide(): void {
  test('RS-3: doc/guide/replay.md states the points of the PRD', () => {
    const root = join(import.meta.dirname, '..');
    const guide = readFileSync(join(root, 'doc', 'guide', 'replay.md'), 'utf8');
    const points = [
      'LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative',
      'LEXLEGIS_SEED=48213 node --test laws/wallet.test.ts',
      'LEXLEGIS_SEED=48213 npx vitest run laws/wallet.test.ts',
      'under node:test and under Vitest',
      'ORDER BY',
      'Math.random()', 'Date.now()', 'new Date()', 'performance.now()', 'crypto.randomUUID()',
      'does not await',
      'module variable',
      'JSON.parse',
      'leaves `LEXLEGIS_SEED` set',
      'error type',
      '1000',
      'https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#replay-and-shrinking',
    ];
    for (const p of points) assert.ok(guide.includes(p), p);
    assert.match(readFileSync(join(root, 'doc', 'documentation_index.md'), 'utf8'), /guide\/replay\.md/);
  });
}

export function rsRepeat(runner: Runner): void {
  test(`RS-4: the failure is repeated once before shrinking, under ${runner}`, async () => {
    const r = await runAll('repeat', runner);
    expectExit(r, 1);
    // A failure that does not repeat: the search steps, and the message says so. Never shown as passed.
    failed(r, 'flaky_once', { reason: 'check', message: `once; ${NO_REPEAT}`, steps: ['go()', 'go()'], runs: 2 });
    failed(r, 'other_failure', { reason: 'error', message: `action "go": RangeError: first; ${NO_REPEAT}`, steps: ['go()'], runs: 2 });
    // Zero steps: the repeat runs, no candidate.
    failed(r, 'zero_steps', { reason: 'check', message: 'fails at setup', steps: [], runs: 2 });
    // No candidate accepted: the message comes from the repeat, run 2. The empty candidate was run 3.
    failed(r, 'repeat_message', { reason: 'check', message: 'run 2', steps: ['go()'], runs: 3 });
    assert.ok(!/✔ flaky_once|✓ flaky_once|(?<!not )ok \d+ - flaky_once/.test(output(r)), output(r));
  });
}

export function rsShrinkSteps(runner: Runner): void {
  test(`RS-5: shrinking removes steps that do not matter, under ${runner}`, async () => {
    const r = await runAll('shrink-steps', runner, '2');
    expectExit(r, 1);
    failed(r, 'break_any', { reason: 'check', message: 'broken', steps: ['break()'] });
    failed(r, 'open_break', { reason: 'check', message: 'broken', steps: ['open()', 'break()'] });
    // A candidate with another error type is rejected: x stays, because without it b throws another type.
    failed(r, 'type_change', { reason: 'error', message: 'action "b": RangeError: with x', steps: ['x()', 'a()', 'b()'] });
    failed(r, 'cause_change', { reason: 'error', message: 'action "b": RangeError: outer', steps: ['x()', 'a()', 'b()'] });
    failed(r, 'string_change', { reason: 'error', message: 'action "b": Error: with x', steps: ['x()', 'a()', 'b()'] });
    // The message comes from the last accepted candidate.
    failed(r, 'last_message', { reason: 'check', message: 'n is 10', steps: ['add(10)'] });
    // A failed c.verify (the search) and a failed node:assert call (the shrunk steps) match.
    failed(r, 'assert_or_verify', { reason: 'check', message: 'broken (assert)', steps: ['break()'] });
    assert.deepEqual([...new Set(outLines(r, 'assert-or-verify'))].sort(), ['assert', 'verify']);
  });

  if (runner === 'vitest') {
    test('RS-5: a failed expect and a failed c.verify match under vitest', async () => {
      const r = await runAll('shrink-steps-vitest', 'vitest', '2');
      expectExit(r, 1);
      failed(r, 'expect_or_verify', { reason: 'check', message: 'broken (verify)', steps: ['break()'] });
      assert.deepEqual([...new Set(outLines(r, 'expect-or-verify'))].sort(), ['expect', 'verify']);
    });
  }
}

export function rsShrinkValues(): void {
  test('RS-6: shrinking makes input values smaller', async () => {
    const [r, five] = await Promise.all([runAll('shrink-values', 'node'), runAll('shrink-values', 'node', '5')]);
    expectExit(r, 1);
    failed(r, 'at_least_ten', { reason: 'check', message: 'n is 10', steps: ['add(10)'] });
    failed(r, 'at_most_minus_ten', { reason: 'check', message: 'n is -10', steps: ['add(-10)'] });
    // The value stays on the side of the original value.
    for (const x of [r, five]) {
      const original = Number(outLines(x, 'BothSidesLaw-fail')[0]);
      const want = original < 0 ? '-5' : '5';
      failed(x, 'both_sides', { reason: 'check', message: `n is ${want}`, steps: [`add(${want})`] });
    }
    assert.deepEqual([Number(outLines(r, 'BothSidesLaw-fail')[0]) < 0, Number(outLines(five, 'BothSidesLaw-fail')[0]) > 0], [true, true]);
    failed(r, 'mixed', { reason: 'check', message: 'went', steps: ['go(false, "", "first")'] });
    failed(r, 'emoji', { reason: 'check', message: 'emoji', steps: ['say("😀")'] });
    failed(r, 'pair', { reason: 'check', message: 'a - b is 5', steps: ['pair(5, 0)'] });
    // The full safe range: every tried value is a safe integer, never -0.
    failed(r, 'safe_range', { reason: 'check', message: 'n is 1001', steps: ['add(1001)'] });
    const tried = outLines(r, 'SafeRangeLaw');
    assert.ok(tried.length > 10);
    for (const v of tried) {
      assert.ok(v !== '-0', v);
      assert.ok(Number.isSafeInteger(Number(v)), v);
    }
  });
}

/** The lines of OUT/<name>, split into runs at each `run` line. */
const runsOf = (r: RunResult, name: string) =>
  outLines(r, name).reduce<string[][]>((all, l) => (l === 'run' ? [...all, []] : (all.at(-1)?.push(l), all)), []);

export function rsCandidates(): void {
  test('RS-7: each candidate is a valid run', async () => {
    const r = await runAll('candidates', 'node');
    expectExit(r, 1);
    // A step without its entry is skipped, and IDs come from the run that uses them.
    const uuid = failed(r, 'uuid', { reason: 'check', message: 'used', steps: steps(recordOf(r, 'uuid')) ?? [] });
    assert.deepEqual(uuid.steps?.map((s) => s.action), ['create', 'use']);
    const uuidRuns = runsOf(r, 'uuid');
    assert.equal(uuidRuns.length, uuid.runs);
    for (const run of uuidRuns) {
      for (const [i, l] of run.entries()) if (l.startsWith('use ')) assert.ok(run.slice(0, i).includes(`create ${l.slice(4)}`), run.join(','));
    }
    // The last run is the accepted candidate: its ID is the reported one.
    assert.ok(uuidRuns.some((run) => run.includes(`use ${JSON.parse(uuid.steps?.[1].input.id ?? '""')}`)));
    // A step whose condition is false is not called.
    failed(r, 'cond', { reason: 'check', message: 'hit', steps: ['open()', 'hit()'] });
    for (const run of runsOf(r, 'cond')) if (run.includes('hit')) {
      assert.ok(run.indexOf('open') >= 0, run.join(','));
      assert.ok(run.indexOf('open') < run.indexOf('hit'), run.join(','));
    }
    // Conditions are evaluated after the last step and with zero steps, as in the search.
    failed(r, 'arm_probe', { reason: 'error', message: 'condition "probe": Error: probe broke', steps: ['arm()'], runs: 3 });
    failed(r, 'condition_throws', { reason: 'error', message: 'condition "go": Error: condition broke', steps: [], runs: 2 });
    failed(r, 'choice_throws', { reason: 'error', message: 'choice "go": Error: choice broke', steps: [], runs: 2 });
    // A configuration error in a candidate stops shrinking. The record keeps the best failure so far.
    const config = recordOf(r, 'config_in_shrink');
    assert.equal(config.state, 'did not run');
    assert.match(config.cause ?? '', /^lexlegis: configuration error: law config_in_shrink, actions\(\): the actions were \[go\] in the first run, now \[go, extra\]/);
    assert.deepEqual([config.seed, config.runs, config.reason, config.message, steps(config)], ['1', 4, 'check', 'steps is 2', ['go()', 'go()']]);
    const text = output(r);
    const at = text.indexOf('law config_in_shrink, actions()');
    assert.ok(at >= 0, text);
    assert.ok(text.indexOf('failure before the stop (check), seed 1, 4 runs', at) > at, text);
  });
}

export function rsRuns(runner: Runner): void {
  test(`RS-8: runs counts the search, the repeat and each candidate that started, under ${runner}`, async () => {
    const r = await runAll('runs', runner);
    expectExit(r, 1);
    // Search run 1, the repeat, the empty candidate and one candidate of one step. The second candidate of one
    // step is the same as the first, so it does not run.
    failed(r, 'two_go', { reason: 'check', message: 'steps is 2', steps: ['go()', 'go()'], runs: 4 });
    failed(r, 'late', { reason: 'check', message: 'steps is 2', steps: ['go()', 'go()'], runs: 6 });
    assert.deepEqual([recordOf(r, 'pass_seven').runs, recordOf(r, 'pass_default').runs], [7, 500]);
    // The factory calls that read the name and the declarations are not runs.
    assert.equal(outLines(r, 'factory-seven').length, 7 + 2);
    // Each hook ran once in each run.
    for (const [law, cls] of [['two_go', 'TwoGoLaw'], ['late', 'LateLaw'], ['pass_seven', 'PassSevenLaw']]) {
      const lines = outLines(r, `hooks-${cls}`);
      const runs = recordOf(r, law).runs;
      assert.deepEqual([lines.filter((l) => l === 'before').length, lines.filter((l) => l === 'after').length], [runs, runs], law);
    }
  });
}

export function rsLimit(): void {
  test('RS-9: at most 1000 candidate runs after the repeat', async () => {
    const r = await runAll('limit', 'node');
    expectExit(r, 1);
    const rec = recordOf(r, 'limit');
    assert.deepEqual([rec.state, rec.reason, rec.message, rec.runs], ['failed', 'check', 'count is 1500', 1002]);
    // All 1500 original steps with their original values.
    assert.deepEqual(rec.steps?.map((s) => s.input.n), outLines(r, 'first'));
    assert.equal(rec.steps?.length, 1500);
  });
}

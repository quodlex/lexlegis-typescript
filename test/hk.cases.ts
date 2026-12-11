import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import type { LawRecord } from '../src/record.ts';
import { copyFixture, expectExit, lawFiles, outLines, recordOf, runCommandJson, runRunner, type RunResult, type Runner } from './helpers/project.ts';

// Integration cases of the reset PRD (plan 04). Each runs the fixtures of test/fixtures/hk/<case>/ under one runner.

async function runAll(fixture: string, runner: Runner, seed = '1'): Promise<RunResult> {
  const p = copyFixture(`hk/${fixture}`, runner);
  return runRunner(p, { files: lawFiles(p), env: { LEXLEGIS_SEED: seed } });
}

/**
 * Runs each law of the fixture alone, with LEXLEGIS_LAW, so that the stop file that one hook failure writes does not
 * stop the other laws. A first run finds the law names. All runs share one OUT. The result joins the runs: the
 * highest exit code, both streams, and the records of the selected laws.
 */
async function runEach(fixture: string, runner: Runner): Promise<RunResult> {
  const p = copyFixture(`hk/${fixture}`, runner);
  const first = await runRunner(p, { files: lawFiles(p), env: { LEXLEGIS_SEED: '1', OUT: mkdtempSync(join(p.dir, 'out-')) } });
  const laws = [...new Set(first.records.map((r) => r.law))];
  const out = mkdtempSync(join(p.dir, 'out-'));
  const all = await Promise.all(laws.map((law) => runRunner(p, { files: lawFiles(p), env: { LEXLEGIS_SEED: '1', LEXLEGIS_LAW: law, OUT: out } })));
  return {
    code: Math.max(...all.map((r) => r.code ?? 99)),
    stdout: all.map((r) => r.stdout).join('\n'),
    stderr: all.map((r) => r.stderr).join('\n'),
    records: all.flatMap((r) => r.records.filter((x) => x.state !== 'filtered')),
    out,
  };
}

const output = (r: RunResult) => `${r.stdout}\n${r.stderr}`;
const count = (lines: string[], line: string) => lines.filter((l) => l === line).length;
const repeat = <T>(items: T[], n: number): T[] => Array.from({ length: n }, () => items).flat();
const hooks = (r: RunResult, cls: string) => outLines(r, `hooks-${cls}`);

/** Each run called each hook once: the counts of `before` and `after` equal `runs` of the record. */
function balanced(r: RunResult, law: string, cls: string): LawRecord {
  const rec = recordOf(r, law);
  const lines = hooks(r, cls);
  assert.ok(rec.runs !== undefined && rec.runs > 0, JSON.stringify(rec));
  assert.deepEqual([count(lines, 'before'), count(lines, 'after')], [rec.runs, rec.runs], `${law}: ${lines.join(',')}`);
  return rec;
}

/** The law did not run because of a hook failure, with `cause` as its cause and the seed 1. */
function hookFailed(r: RunResult, law: string, cause: string | RegExp): LawRecord {
  const rec = recordOf(r, law);
  assert.deepEqual([rec.state, rec.seed], ['did not run', '1'], JSON.stringify(rec));
  if (typeof cause === 'string') assert.equal(rec.cause, cause);
  else assert.match(rec.cause ?? '', cause);
  // The test of the law fails with the text of the hook failure, escaped.
  const first = (rec.cause ?? '').split('\n')[0].replaceAll('\u001b', '\\x1b');
  assert.ok(output(r).includes(first), `output lacks ${JSON.stringify(first)}`);
  return rec;
}

const line = (law: string, hook: string, run: number, text: string) => `lexlegis: hook failure: law ${law}, ${hook}, run ${run}: ${text}`;

export function hkHooks(runner: Runner): void {
  test(`HK-1: hooks around every search run, and the Hooks case, under ${runner}`, async () => {
    const r = await runAll('hooks', runner);
    expectExit(r, 1);
    // The Hooks case: both counts are equal, and equal to runs in the record.
    const counts = recordOf(r, 'counts');
    assert.deepEqual([counts.state, counts.runs], ['passed', 20]);
    assert.deepEqual([outLines(r, 'count-before').length, outLines(r, 'count-after').length], [20, 20]);

    // No part of a run starts before the previous part settled, and afterRun settles before the next factory call.
    const order = outLines(r, 'order');
    const parts = order.filter((l) => l !== 'factory');
    for (let i = 0; i < parts.length; i += 2) {
      assert.equal(parts[i + 1], parts[i].replace(/ start$/, ' end'), order.join('\n'));
    }
    const run = ['before', 'given', 'check', 'action', 'check', 'action', 'check', 'after'];
    const runLines = ['factory', ...run.flatMap((p) => [`${p} start`, `${p} end`])];
    assert.deepEqual(order, ['factory', 'factory', ...repeat(runLines, 3)]);

    // A field that beforeRun sets is seen by given, each action, each check and afterRun of the same run.
    const field = outLines(r, 'field');
    assert.equal(field.length, 3 * 5);
    assert.ok(field.every((l) => l.endsWith(' same')), field.join('\n'));

    // Hooks that return nothing, async hooks, no hooks, and only one hook.
    for (const [law, cls] of [['sync_hooks', 'SyncHooksLaw'], ['async_hooks', 'AsyncHooksLaw']]) {
      assert.equal(recordOf(r, law).state, 'passed');
      assert.deepEqual(hooks(r, cls), repeat(['before', 'given', 'after'], 3));
    }
    for (const law of ['no_hooks', 'only_before', 'only_after']) assert.equal(recordOf(r, law).state, 'passed', law);
    assert.deepEqual([...outLines(r, 'only')].sort(), [...repeat(['after'], 3), ...repeat(['before'], 3)]);

    // No hook on the objects of the registration and test start calls.
    assert.deepEqual(outLines(r, 'probe'), ['before 3', 'after 3', 'before 4', 'after 4', 'before 5', 'after 5']);

    // No hook for a configuration error before the first run.
    assert.equal(recordOf(r, 'runs_zero').state, 'did not run');
    assert.deepEqual(hooks(r, 'RunsZeroLaw'), []);
  });

  test(`HK-1: the Hooks case exits with 0 under the command, and a law that --law does not select calls no hook, under ${runner}`, async () => {
    const c = await runCommandJson(copyFixture('hk/hooks', runner), ['--law=counts']);
    expectExit(c, 0);
    assert.deepEqual(c.report?.laws.map((l) => [l.name, l.status, l.runs]), [['counts', 'passed', 20]]);
    assert.deepEqual([outLines(c, 'count-before').length, outLines(c, 'count-after').length], [20, 20]);
    // The laws that --law does not select: no hook, and no factory call after registration.
    for (const cls of ['SyncHooksLaw', 'AsyncHooksLaw', 'RunsZeroLaw']) assert.deepEqual(hooks(c, cls), [], cls);
    assert.deepEqual([outLines(c, 'only'), outLines(c, 'probe'), outLines(c, 'field')], [[], [], []]);
    assert.deepEqual(outLines(c, 'order'), ['factory'], 'registration only');
  });

  test(`HK-1: no hook for an invalid LEXLEGIS_SEED under ${runner}`, async () => {
    const r = await runAll('hooks', runner, '-1');
    expectExit(r, 1);
    assert.ok(r.records.every((x) => x.state === 'did not run'));
    assert.deepEqual([outLines(r, 'count-before'), outLines(r, 'probe'), hooks(r, 'SyncHooksLaw')], [[], [], []]);
    assert.deepEqual(outLines(r, 'order'), ['factory'], 'registration only');
  });
}

export function hkCleanup(runner: Runner): void {
  test(`HK-2: afterRun after a run that does not pass under ${runner}`, async () => {
    const r = await runAll('cleanup', runner);
    expectExit(r, 1);
    // A failed check: afterRun settles before the next run starts, and the failure is reported.
    const check = balanced(r, 'check_fails', 'CheckFailsLaw');
    assert.deepEqual([check.state, check.reason, check.message, check.steps], ['failed', 'check', 'check fails', []]);
    const lines = hooks(r, 'CheckFailsLaw');
    lines.forEach((l, i) => {
      if (l === 'after') assert.equal(lines[i + 1], 'after end', lines.join(','));
    });
    // given, actions, a condition, a choice function, an action or a check throws or rejects.
    const failures: [string, string, string][] = [
      ['given_throws', 'GivenThrowsLaw', 'setup: Error: given boom'],
      ['given_rejects', 'GivenRejectsLaw', 'setup: Error: given rejects'],
      ['actions_throws', 'ActionsThrowsLaw', 'actions: Error: actions boom'],
      ['condition_throws', 'ConditionThrowsLaw', 'condition "go": Error: condition boom'],
      ['choice_throws', 'ChoiceThrowsLaw', 'choice "go": Error: choice boom'],
      ['action_throws', 'ActionThrowsLaw', 'action "go": Error: action boom'],
      ['action_rejects', 'ActionRejectsLaw', 'action "go": Error: action rejects'],
      ['check_throws', 'CheckThrowsLaw', 'check: TypeError: check boom'],
    ];
    for (const [law, cls, message] of failures) {
      const rec = balanced(r, law, cls);
      assert.deepEqual([rec.state, rec.reason, rec.message], ['failed', 'error', message], law);
    }
    // A configuration error in a run, after beforeRun: afterRun runs.
    assert.equal(recordOf(r, 'changed_declaration').state, 'did not run');
    assert.deepEqual(hooks(r, 'ChangedDeclarationLaw'), ['before', 'given', 'after', 'before', 'given', 'after']);
    const later = recordOf(r, 'rejections_later');
    assert.deepEqual([later.state, later.cause], ['did not run', 'lexlegis: configuration error: law rejections_later, rejections(): it threw Error: rejections boom']);
    assert.deepEqual(hooks(r, 'RejectionsLaterLaw'), ['before', 'given', 'after']);
    // A factory that throws or gives a wrong value in the call for a run: no hook.
    for (const [law, cls] of [['factory_throws', 'FactoryThrowsLaw'], ['factory_other', 'FactoryOtherLaw']]) {
      assert.equal(recordOf(r, law).state, 'did not run', law);
      assert.deepEqual(hooks(r, cls), [], law);
    }
  });
}

export function hkShared(): void {
  test('HK-4: share one reset through a base class', async () => {
    const r = await runAll('shared', 'node');
    expectExit(r, 0);
    assert.deepEqual(outLines(r, 'reset-InheritsLaw'), repeat(['base before', 'base after'], 3));
    // An override that awaits super runs both parts in the order of the code.
    assert.deepEqual(outLines(r, 'reset-ExtendsLaw'), repeat(['own before', 'base before', 'own before end', 'base after', 'own after'], 2));
  });
}

export function hkCore(): void {
  const root = join(import.meta.dirname, '..');

  test('HK-8: the built core imports only node: modules and files of the package', () => {
    const dist = join(root, 'dist');
    const files = new Set<string>();
    const outside = new Set<string>();
    const walk = (file: string) => {
      if (files.has(file)) return;
      files.add(file);
      for (const m of readFileSync(file, 'utf8').matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*)['"]([^'"]+)['"]/g)) {
        if (m[1].startsWith('.')) walk(resolve(dirname(file), m[1]));
        else outside.add(m[1]);
      }
    };
    walk(join(dist, 'index.js'));
    assert.ok(files.has(join(dist, 'law.js')), [...files].join('\n'));
    assert.ok([...files].every((f) => f.startsWith(dist + '/')), [...files].join('\n'));
    for (const spec of outside) {
      assert.ok(spec.startsWith('node:'), spec);
      assert.ok(!['node:test', 'node:sqlite'].includes(spec), spec);
    }
  });

  test('HK-8: the package has no dependency, and Vitest is an optional peer', () => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Record<string, Record<string, unknown> | undefined>;
    assert.equal(pkg.dependencies, undefined);
    assert.deepEqual(Object.keys(pkg.peerDependencies ?? {}), ['vitest']);
    assert.deepEqual(pkg.peerDependenciesMeta, { vitest: { optional: true } });
  });

  test('HK-8: a project that installs the packed package runs a law with hooks through npx --no -- lexlegis --runner=node', () => {
    const work = mkdtempSync(join(tmpdir(), 'lexlegis-pack-'));
    const npm = (args: string[], cwd: string) => {
      const r = spawnSync('npm', args, { cwd, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
      assert.equal(r.status, 0, `npm ${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
      return r.stdout;
    };
    const tgz = npm(['pack', '--silent', '--pack-destination', work], root).trim().split('\n').at(-1) ?? '';
    const project = join(work, 'project');
    mkdirSync(join(project, 'laws'), { recursive: true });
    writeFileSync(join(project, 'package.json'), '{ "private": true, "type": "module" }\n');
    npm(['install', '--offline', '--no-audit', '--no-fund', join(work, tgz)], project);
    // No Vitest and no database package.
    assert.deepEqual(readdirSync(join(project, 'node_modules')).sort(), ['.bin', '.package-lock.json', '@quodlex']);
    writeFileSync(
      join(project, 'laws', 'memory.test.ts'),
      `import { appendFileSync } from 'node:fs';
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

const store: number[] = [];

class MemoryLaw extends Law {
  override beforeRun() {
    appendFileSync('hooks.txt', 'before\\n');
  }
  override afterRun() {
    store.length = 0;
    appendFileSync('hooks.txt', 'after\\n');
  }
  given() {}
  actions() {
    return [action('push', {}, () => void store.push(1))];
  }
  check(c: C) {
    c.verify(store.length <= 100, 'the store was reset');
  }
  override runs() {
    return 5;
  }
}

lawTest(() => new MemoryLaw());
`,
    );
    // package.json now names vitest, which is not installed: without --runner=node the command would choose Vitest
    // and exit with 2. So exit 0 shows that npx passed --runner=node to the command (ADR 0004 amendment 3).
    const manifest = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')) as Record<string, unknown>;
    writeFileSync(join(project, 'package.json'), JSON.stringify({ ...manifest, devDependencies: { vitest: '>=5.0.0' } }));
    const r = spawnSync('npx', ['--no', '--', 'lexlegis', '--runner=node'], { cwd: project, encoding: 'utf8', env: { ...process.env, NODE_TEST_CONTEXT: undefined } });
    assert.equal(r.status, 0, `${r.stdout}\n${r.stderr}`);
    assert.match(r.stdout, /^PASSED memory, seed [0-9]+, 5 runs$/m);
    const lines = readFileSync(join(project, 'hooks.txt'), 'utf8').trim().split('\n');
    assert.deepEqual(lines, Array.from({ length: 5 }, () => ['before', 'after']).flat());
    assert.equal(existsSync(join(project, 'node_modules', 'vitest')), false);
  });
}

export function hkFailure(runner: Runner): void {
  test(`HK-5: a hook failure stops the law, and the Failed hook case, under ${runner}`, async () => {
    const r = await runEach('failure', runner);
    expectExit(r, 1);
    // beforeRun fails: no given, afterRun once, no other run.
    hookFailed(r, 'before_throws', line('before_throws', 'beforeRun', 1, 'Error: before boom'));
    hookFailed(r, 'before_rejects', line('before_rejects', 'beforeRun', 1, 'Error: before rejects'));
    assert.deepEqual([hooks(r, 'BeforeThrowsLaw'), hooks(r, 'BeforeRejectsLaw')], [['before', 'after'], ['before', 'after']]);
    // afterRun fails: no other run.
    hookFailed(r, 'after_throws', line('after_throws', 'afterRun', 1, 'Error: after boom'));
    hookFailed(r, 'after_rejects', line('after_rejects', 'afterRun', 1, 'Error: after rejects'));
    assert.deepEqual([hooks(r, 'AfterThrowsLaw'), hooks(r, 'AfterRejectsLaw')], [['before', 'given', 'after'], ['before', 'given', 'after']]);
    // Any thrown value is a hook failure: not an Error, a class in rejections(), an AssertionError.
    hookFailed(r, 'throws_undefined', line('throws_undefined', 'beforeRun', 1, 'undefined: undefined'));
    hookFailed(r, 'throws_string', line('throws_string', 'afterRun', 1, 'string: text'));
    hookFailed(r, 'throws_rejection', line('throws_rejection', 'beforeRun', 1, 'Rejection: listed'));
    hookFailed(r, 'throws_assertion', /^lexlegis: hook failure: law throws_assertion, afterRun, run 1: AssertionError: hook assert/);
    assert.ok(output(r).includes('HookError'), output(r));

    // The run failed, then its afterRun failed: the record keeps the failure with its seed, and the output shows
    // the hook failure first, then the reason, message, steps and seed of that run.
    const found = hookFailed(r, 'found_then_after_fails', line('found_then_after_fails', 'afterRun', 1, 'Error: after boom'));
    assert.deepEqual(
      [found.reason, found.message, found.runs, found.steps],
      ['check', 'n is 1', 1, [{ action: 'go', input: {}, rejected: false }]],
    );
    const text = output(r);
    const at = ['afterRun, run 1: Error: after boom', 'failure before the stop (check), seed 1, 1 run', 'n is 1', '1. go()', 'replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=found_then_after_fails']
      .map((part) => text.indexOf(part, text.indexOf('law found_then_after_fails, afterRun')));
    assert.ok(at.every((n, i) => n >= 0 && (i === 0 || n > at[i - 1])), `${at.join(',')}\n${text}`);

    // A hook failure during shrinking: no further run, and the best sequence so far is kept (HK-5, 04.3).
    // Each failed check noted `<run> <n>`. The search failed in run f. Run f + 4 is the first value candidate
    // that can be accepted, and the hook failed in run f + 5, which is never accepted.
    const fails = new Map(outLines(r, 'shrink-hook').map((l) => l.split(' ').map(Number) as [number, number]));
    const f = Math.min(...fails.keys());
    const best = fails.has(f + 4) ? f + 4 : f + 1;
    const shrinkHook = hookFailed(r, 'shrink_hook', line('shrink_hook', 'afterRun', f + 5, 'Error: after boom'));
    const n = fails.get(best);
    assert.deepEqual(
      [shrinkHook.reason, shrinkHook.message, shrinkHook.runs, shrinkHook.steps],
      ['check', `n is ${n}, run ${best}`, f + 5, [{ action: 'add', input: { n: String(n) }, rejected: false }]],
    );
    assert.equal(hooks(r, 'ShrinkHookLaw').filter((l) => l === 'before').length, f + 5);
    const shrinkText = output(r).slice(output(r).indexOf('law shrink_hook, afterRun'));
    assert.match(shrinkText, new RegExp(`^law shrink_hook, afterRun, run ${f + 5}: Error: after boom\\n\\s*failure before the stop \\(check\\), seed 1, ${f + 5} runs\\n\\s*n is ${n}, run ${best}\\n`));

    // The Failed hook case: afterRun ran.
    hookFailed(r, 'failed_hook', line('failed_hook', 'beforeRun', 1, 'Error: before run raised'));
    assert.deepEqual(outLines(r, 'failed-hook'), ['after ran']);

    // A hook that calls process.exit(0).
    if (runner === 'node') {
      // The process ends: the record stays started, with the seed.
      const exit = recordOf(r, 'exit');
      assert.deepEqual([exit.state, exit.seed], ['started', '1']);
      assert.deepEqual(hooks(r, 'ExitLaw'), ['before']);
    } else {
      // Vitest throws from process.exit, which is a hook failure.
      hookFailed(r, 'exit', /^lexlegis: hook failure: law exit, beforeRun, run 1: Error: process\.exit unexpectedly called/);
      assert.deepEqual(hooks(r, 'ExitLaw'), ['before', 'after']);
    }
  });

  test(`HK-5: under the command, a hook failure stops later laws in the same file and in another file, under ${runner}`, async () => {
    const c = await runCommandJson(copyFixture('hk/stop', runner));
    expectExit(c, 2);
    assert.equal(c.report, undefined);
    // The failure of the earlier law stays, and the law with the hook failure is named.
    assert.match(c.stdout, /^FAILED first_fails \(check\)/m);
    assert.ok(c.stderr.includes('lexlegis: law hook_fails did not run: lexlegis: hook failure: law hook_fails, beforeRun, run 1: Error: before boom'), c.stderr);
    assert.deepEqual(hooks(c, 'HookFailsLaw'), ['before', 'after']);
    // Each later law names the law in the stop file, and calls no factory after registration and no hook.
    for (const [law, cls] of [['same_file_later', 'SameFileLaterLaw'], ['other_file_later', 'OtherFileLaterLaw']]) {
      assert.ok(c.stderr.includes(`lexlegis: law ${law} did not run: lexlegis: law ${law} did not run: law hook_fails had a hook failure`), c.stderr);
      assert.match(c.stdout, new RegExp(`^DID NOT RUN ${law}$`, 'm'));
      assert.deepEqual([outLines(c, `factory-${law}`), hooks(c, cls)], [['1'], []], law);
    }

    // --law selects the law with the hook failure. The other laws stay filtered: no factory call and no hook.
    const one = await runCommandJson(copyFixture('hk/stop', runner), ['--law=hook_fails']);
    expectExit(one, 2);
    assert.equal(one.report, undefined);
    for (const [law, cls] of [['first_fails', 'FirstFailsLaw'], ['same_file_later', 'SameFileLaterLaw'], ['other_file_later', 'OtherFileLaterLaw']]) {
      assert.deepEqual([outLines(one, `factory-${law}`), hooks(one, cls)], [['1'], []], law);
      assert.ok(!one.stderr.includes(`law ${law} did not run`), one.stderr);
    }
  });

  test(`HK-5: the Failed hook case and process.exit(0) in a hook exit with 2 and write no JSON file, under ${runner}`, async () => {
    const failed = await runCommandJson(copyFixture('hk/failure', runner), ['--law=failed_hook']);
    expectExit(failed, 2);
    assert.equal(failed.report, undefined);
    assert.ok(failed.stderr.includes('lexlegis: law failed_hook did not run: lexlegis: hook failure: law failed_hook, beforeRun, run 1'), failed.stderr);
    assert.deepEqual(outLines(failed, 'failed-hook'), ['after ran']);
    const exit = await runCommandJson(copyFixture('hk/failure', runner), ['--law=exit']);
    expectExit(exit, 2);
    assert.equal(exit.report, undefined);
    // node:test: the process ends and the record stays started. Vitest: process.exit throws, a hook failure.
    assert.ok(exit.stderr.includes(runner === 'node' ? 'lexlegis: law exit did not finish, seed 1' : 'lexlegis: law exit did not run: lexlegis: hook failure: law exit, beforeRun'), exit.stderr);
  });

  test(`HK-5: a stop file that cannot be created is a record error, under ${runner}`, async () => {
    const p = copyFixture('hk/stop-plain', runner);
    const r = await runRunner(p, { files: ['laws/unwritable.test.ts'], env: { LEXLEGIS_SEED: '1' } });
    expectExit(r, 1);
    assert.ok(output(r).includes('lexlegis: record error: law unwritable: Error: EACCES'), output(r));
    // The runner output keeps the hook failure that came before the record error.
    assert.ok(output(r).includes('lexlegis: hook failure: law unwritable, beforeRun, run 1: Error: before boom'), output(r));
    assert.deepEqual([recordOf(r, 'unwritable').state, hooks(r, 'UnwritableLaw')], ['started', ['before', 'after']]);
  });

  if (runner === 'vitest') {
    test('HK-5: with sequence.concurrent, laws of one Vitest file still run one at a time, so the first hook failure stops the second', async () => {
      const p = copyFixture('hk/stop-plain', 'vitest');
      const r = await runRunner(p, { files: ['laws/concurrent.test.ts'], env: { LEXLEGIS_SEED: '1' } });
      // The report directory that runRunner created, the only one in the project.
      const reports = join(p.dir, readdirSync(p.dir).find((f) => f.startsWith('reports-')) ?? '');
      expectExit(r, 1);
      hookFailed(r, 'one_fails', line('one_fails', 'beforeRun', 1, 'Error: one boom'));
      const second = recordOf(r, 'two_fails');
      assert.deepEqual([second.state, second.cause], ['did not run', 'lexlegis: law two_fails did not run: law one_fails had a hook failure'], JSON.stringify(second));
      assert.deepEqual(hooks(r, 'TwoFailsLaw'), []);
      assert.equal(readFileSync(join(reports, 'stop'), 'utf8'), 'one_fails');
      assert.deepEqual(readdirSync(reports).filter((f) => !f.endsWith('.json')), ['stop']);
    });

    test('HK-5: expect in a hook under vitest', async () => {
      const r = await runEach('failure-vitest', 'vitest');
      expectExit(r, 1);
      hookFailed(r, 'expect_fails', /^lexlegis: hook failure: law expect_fails, afterRun, run 1: AssertionError: expected 1 to be 2/);
      assert.deepEqual(hooks(r, 'ExpectFailsLaw'), ['before', 'given', 'after']);
      // A passing expect in a hook is not a verification.
      const passes = recordOf(r, 'expect_passes');
      assert.deepEqual([passes.state, passes.reason], ['failed', 'vacuous']);
      assert.match(passes.message ?? '', /no check verified anything in any run/);
    });
  }
}

export function hkMessage(runner: Runner): void {
  test(`HK-6: the text of a hook failure under ${runner}`, async () => {
    const r = await runEach('message', runner);
    expectExit(r, 1);
    const text = output(r);
    // Law, hook, run number, constructor name and message. After runs that passed, the seed follows.
    const error = hookFailed(r, 'error_message', line('error_message', 'afterRun', 3, 'TypeError: connection is closed'));
    assert.equal(error.runs, undefined);
    assert.match(text, /law error_message, afterRun, run 3: TypeError: connection is closed\n\s*seed 1\n/);
    hookFailed(r, 'value', line('value', 'beforeRun', 1, 'number: 42'));
    // The run number counts the repeat: the search run 1 failed, and afterRun failed in the repeat, run 2.
    // The output shows the failure of the search run (HK-5, 04.3).
    const repeat = hookFailed(r, 'repeat_hook', line('repeat_hook', 'afterRun', 2, 'Error: after boom'));
    assert.deepEqual([repeat.reason, repeat.message, repeat.runs, repeat.steps?.length], ['check', 'n is 1, run 1', 2, 1]);
    assert.match(text, /law repeat_hook, afterRun, run 2: Error: after boom\n\s*failure before the stop \(check\), seed 1, 2 runs\n\s*n is 1, run 1\n\s*1\. go\(\)/);
    // A value that cannot become text. afterRun still runs once after the failed beforeRun.
    hookFailed(r, 'no_text', line('no_text', 'beforeRun', 1, 'object: the value could not be converted to text'));
    assert.deepEqual(hooks(r, 'NoTextLaw'), ['after']);
    hookFailed(r, 'getter', line('getter', 'afterRun', 1, 'object: the value could not be converted to text'));
    // The messages of the cause chain are in the failure text itself.
    hookFailed(r, 'cause', line('cause', 'beforeRun', 1, 'Error: outer'));
    assert.match(text, /caused by: Error: outer\n\s*caused by: RangeError: inner/);
    // Both hooks, one on each line, beforeRun first.
    hookFailed(r, 'both', `${line('both', 'beforeRun', 1, 'Error: before boom')}\n${line('both', 'afterRun', 1, 'Error: after boom')}`);
    assert.match(text, /law both, beforeRun, run 1: Error: before boom\n\s*lexlegis: hook failure: law both, afterRun, run 1: Error: after boom/);
    // A configuration error of the same run on the next line.
    hookFailed(
      r,
      'config',
      `${line('config', 'afterRun', 1, 'Error: after boom')}\nlexlegis: configuration error: law config, actions(): it returned no action. A law needs at least one action`,
    );
    // A control character in the hook error is escaped in the failure text.
    hookFailed(r, 'escape', line('escape', 'afterRun', 1, 'Error: bad \u001b[31m red'));
    assert.ok(text.includes('Error: bad \\x1b[31m red'));
    // The runner prints the cause itself, raw. The text of lexlegis has no raw control character.
    for (const l of text.split('\n').filter((x) => x.includes('lexlegis:') || x.includes('caused by:'))) assert.ok(!l.includes('\u001b'), l);
  });
}

export function hkShrink(): void {
  test('HK-3: the repeat, shrinking and a replay reset every run', async () => {
    const [one, two] = await Promise.all([runAll('shrink', 'node'), runAll('shrink', 'node')]);
    for (const r of [one, two]) {
      expectExit(r, 1);
      const rec = recordOf(r, 'store');
      assert.equal(rec.state, 'failed');
      // More runs than the search alone: the repeat and candidates ran, each with both hooks.
      const lines = outLines(r, 'hooks');
      assert.deepEqual([count(lines, 'before'), count(lines, 'after')], [rec.runs, rec.runs]);
    }
    // The store outside the law is reset by the hooks, so the replay gives the same failure and steps.
    const a = recordOf(one, 'store');
    const b = recordOf(two, 'store');
    assert.deepEqual([b.reason, b.message, b.steps, b.runs], [a.reason, a.message, a.steps, a.runs]);
    assert.match(a.message ?? '', /^sum is 1[5-9]\d$/);
  });
}

/** Rows in the table of an SQLite file, read through a new connection. */
function sqliteRows(file: string, table: string): number {
  const db = new DatabaseSync(file);
  try {
    return Number((db.prepare(`SELECT count(*) AS n FROM ${table}`).get() as { n: number }).n);
  } finally {
    db.close();
  }
}

export function hkDatabase(): void {
  test('HK-1: hooks that roll back a node:sqlite transaction: no run sees an earlier row, and no row remains', async () => {
    const r = await runAll('database', 'node');
    expectExit(r, 0);
    const rec = recordOf(r, 'rollback');
    assert.deepEqual([rec.state, rec.runs], ['passed', 10]);
    // Every run started with no row, and some runs wrote rows.
    assert.deepEqual(outLines(r, 'seen'), repeat(['0'], 10));
    assert.ok(outLines(r, 'rows').some((n) => Number(n) > 0), outLines(r, 'rows').join(','));
    assert.equal(sqliteRows(join(r.out, 'app.db'), 'items'), 0);
  });
}

export function hkLimits(runner: Runner): void {
  test(`HK-7: a module variable, a file and a row that a second connection commits remain after a rollback, under ${runner}`, async () => {
    const p = copyFixture('hk/limits', runner);
    const r = await runRunner(p, { files: ['laws/remains.test.ts'], env: { LEXLEGIS_SEED: '1' } });
    expectExit(r, 0);
    assert.equal(recordOf(r, 'remains').state, 'passed');
    // At the start of each run: the module variable, the file lines and the committed rows of the second connection
    // all count the earlier changes. The rows of the reset connection are gone.
    const starts = outLines(r, 'start').map((l) => l.split(' ').map(Number));
    assert.equal(starts.length, 10);
    for (const [changes, lines, audit, items] of starts) assert.deepEqual([lines, audit, items], [changes, changes, 0]);
    assert.ok((starts.at(-1)?.[0] ?? 0) > 0, 'an earlier run made a change');
    assert.equal(sqliteRows(join(r.out, 'app.db'), 'items'), 0);
    assert.ok(sqliteRows(join(r.out, 'app.db'), 'audit') > 0);
  });

  test(`HK-7: a promise that afterRun does not await and that rejects gives exit code 2 under the command, under ${runner}`, async () => {
    const c = await runCommandJson(copyFixture('hk/limits', runner), ['--law=unawaited']);
    expectExit(c, 2);
    assert.equal(c.report, undefined);
    assert.ok(c.stderr.includes('unawaited reset failed'), c.stderr);
  });
}

export function hkPage(): void {
  test('HK-7: doc/guide/reset.md holds every fact, table row and limit, and links the specification', () => {
    const page = readFileSync(join(import.meta.dirname, '..', 'doc', 'guide', 'reset.md'), 'utf8');
    const parts = [
      'https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#reset',
      'class StockNeverNegativeLaw extends Law',
      // The facts.
      'The core resets nothing outside the new law object',
      'A factory that passes a shared object shares its state',
      'also in the repeat, shrinking and replay, so a slow hook costs more',
      '`afterRun` runs after a failed `beforeRun`',
      'A hook must `await` every promise that it starts',
      'An override that does not call the inherited hook',
      'An override that calls an async inherited hook without `await`',
      'A misspelled hook name',
      '`noImplicitOverride`',
      '`@typescript-eslint/no-floating-promises`',
      '`beforeEach` and `afterEach` of node:test and Vitest run once for each law',
      'Do not run laws at the same time',
      'A hook that never settles is not stopped by the library',
      '`expect.soft` in a hook is not supported',
      'Use a disposable database',
      'Do not put secrets in a hook error',
      // The table rows.
      '| Sent HTTP requests, email, jobs on a queue |',
      '| Module variables, singletons, `globalThis`, `process.env` |',
      '| Spies, mocks, fake timers and stubbed globals or environment variables of the test runner |',
      '| In-process caches and external caches |',
      '| Files |',
      '| Timers, intervals, pending promises, workers and child processes that a run started.',
      '| Writes that the application commits, or that use another connection, also from a connection pool |',
      '| Statements that commit implicitly, and sequences that a rollback does not return.',
      '| The real clock and the random numbers of the application |',
      '| Anything after a process ends: `process.exit`, an uncaught exception, a signal, a time limit of CI |',
      // The four limits with their exit codes.
      '1. **No command, no stop.**',
      'exit with code 1, not 2',
      '2. **The process ends before the report.**',
      '3. **Errors that only the runner sees.**',
      'the exit code is 2 if the law passed, and can be 1 if the law failed',
      '4. **A hook that never settles.**',
      'the time limit stops the runner and gives exit code 2',
    ];
    for (const part of parts) assert.ok(page.includes(part), `reset.md lacks ${JSON.stringify(part)}`);
  });
}

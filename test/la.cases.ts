import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import type { LawRecord } from '../src/record.ts';
import { copyFixture, expectExit, lawFiles, outLines, recordOf, runCommandJson, runRunner, type RunResult, type Runner } from './helpers/project.ts';

// Integration cases of the law authoring PRD (plan 02). Each runs the fixtures of test/fixtures/la/<case>/ under one runner.

const PREFIX = 'lexlegis: configuration error: ';

/** Runs every law file of the fixture under the runner. */
async function runAll(fixture: string, runner: Runner, env?: Record<string, string>): Promise<RunResult> {
  const p = copyFixture(`la/${fixture}`, runner);
  return runRunner(p, { files: lawFiles(p), ...(env ? { env } : {}) });
}

const output = (r: RunResult) => `${r.stdout}\n${r.stderr}`;

/** The law did not run, and its cause is the configuration error `message` (after the prefix). */
function didNotRun(r: RunResult, law: string, message: string): LawRecord {
  const rec = recordOf(r, law);
  assert.equal(rec.state, 'did not run', JSON.stringify(rec));
  assert.equal(rec.cause, PREFIX + message);
  return rec;
}

/** The file failed to load: no record, and the output shows the message. */
function failedToLoad(r: RunResult, message: string): void {
  assert.ok(output(r).includes(message), `output lacks ${JSON.stringify(message)}\n${output(r)}`);
}

export function laDeclare(runner: Runner): void {
  test(`LA-1: declare and run a law, and wrong factories and members, under ${runner}`, async () => {
    const r = await runAll('declare', runner);
    expectExit(r, 1);
    const wallet = recordOf(r, 'balance_never_negative');
    assert.equal(wallet.state, 'passed');
    assert.equal(wallet.runs, 5);
    // Once at registration, once at test start, once for each run.
    assert.equal(outLines(r, 'factory-wallet').length, 7);
    assert.equal(recordOf(r, 'js_balance_never_negative').state, 'passed');

    didNotRun(r, 'no_check', 'law no_check, check(): the law has no check() method');
    didNotRun(r, 'check_field', 'law check_field, check(): check must be a method, got "yes"');
    didNotRun(r, 'throws_at_start', 'law throws_at_start, factory: the factory threw Error: start boom');
    assert.equal(outLines(r, 'factory-throws_at_start').length, 2, 'no run started');
    didNotRun(r, 'throws_in_run', 'law throws_in_run, factory: the factory threw Error: run boom');
    didNotRun(
      r,
      'other_class',
      'law other_class, factory: the factory returned an object of class ThrowsAtStartLaw, but of class OtherClassLaw at registration. It must always return the same class',
    );
    didNotRun(r, 'same_object', 'law same_object, factory: the factory returned the same object twice. It must return a new object on each call');
    failedToLoad(r, `${PREFIX}factory: the factory must return a new object of a class that extends Law, got an object (Object)`);
    failedToLoad(r, `${PREFIX}factory: the factory must return a law object, not a promise. Do not make the factory async`);
    failedToLoad(r, 'factory boom at registration');
    assert.equal(r.records.length, 8);
  });
}

export function laActions(runner: Runner): void {
  test(`LA-2: actions and inputs under ${runner}`, async () => {
    const r = await runAll('actions', runner, { LEXLEGIS_SEED: '1' });
    expectExit(r, 1);
    assert.equal(recordOf(r, 'inputs').state, 'passed');
    // Keys that look like array indexes come first, as Object.keys gives them.
    assert.deepEqual([...new Set(outLines(r, 'keys'))], ['2,b,a']);
    assert.deepEqual([...new Set(outLines(r, 'empty'))], ['{}']);

    didNotRun(r, 'empty_actions', 'law empty_actions, actions(): it returned no action. A law needs at least one action');
    didNotRun(r, 'async_actions', 'law async_actions, actions(): it must return an array of actions, got a promise. Do not make actions() async');
    didNotRun(r, 'not_action', 'law not_action, actions(): entry 0 must come from action(), got an object (Object)');
    didNotRun(r, 'duplicate', 'law duplicate, actions(): two actions have the name go');
    didNotRun(r, 'empty_name', 'law empty_name, actions: an action name must be a non-empty string, got ""');
    didNotRun(r, 'call_not_function', 'law call_not_function, action go: call must be a function, got "call"');
    didNotRun(r, 'null_inputs', 'law null_inputs, action go: inputs must be a plain object such as {} or { n: Gen.int(0, 9) }, got null');
    didNotRun(r, 'not_gen', 'law not_gen, action go, input n: an input must be a generator from Gen, got 5');
    didNotRun(r, 'symbol_key', 'law symbol_key, action go: an input name must be a string, not a symbol');
  });
}

export function laGenerators(runner: Runner): void {
  test(`LA-3: generator errors under ${runner}`, async () => {
    const r = await runAll('generators', runner);
    expectExit(r, 1);
    failedToLoad(r, `${PREFIX}Gen.int(5, 1) needs two safe integers with min <= max`);
    const needs = 'needs two safe integers with min <= max';
    didNotRun(r, 'int_range', `law int_range, actions: Gen.int(200, -10) ${needs}`);
    didNotRun(r, 'int_nan', `law int_nan, actions: Gen.int(NaN, 1) ${needs}`);
    didNotRun(r, 'int_bigint', `law int_bigint, actions: Gen.int(1n, 2) ${needs}`);
    didNotRun(r, 'int_string', `law int_string, actions: Gen.int("1", 2) ${needs}`);
    didNotRun(r, 'empty_choice', 'law empty_choice, actions: Gen.choice([]) needs at least one value');
    didNotRun(r, 'set_choice', 'law set_choice, actions: Gen.choice(an object (Set)) needs an array or a function that returns an array');
    assert.deepEqual(outLines(r, 'called'), [], 'no action ran');
    // beforeRun and given ran before the error in actions(), and afterRun after it (unit 04.1).
    assert.deepEqual(outLines(r, 'hooks-IntRangeLaw'), ['before', 'given', 'after']);
    assert.equal(recordOf(r, 'five').state, 'passed');
  });
}

export function laCondition(runner: Runner): void {
  test(`LA-4: conditions, and the Condition case, under ${runner}`, async () => {
    const r = await runAll('condition', runner);
    expectExit(r, 1);
    assert.equal(recordOf(r, 'condition').state, 'passed');
    // `never` was never called and its list never computed: the law is vacuous, not an error.
    const never = recordOf(r, 'never');
    assert.deepEqual([never.state, never.reason], ['failed', 'vacuous']);
    assert.match(never.message ?? '', /action never: never available/);

    didNotRun(r, 'when_twice', 'law when_twice, action go: when is called twice. Combine the conditions in one function');
    didNotRun(r, 'when_not_function', 'law when_not_function, action go: when needs a function, got true');
    const sync = 'A condition must return true or false synchronously';
    didNotRun(r, 'condition_number', `law condition_number, action go: the condition returned 1. ${sync}`);
    didNotRun(r, 'condition_promise', `law condition_promise, action go: the condition returned a promise. ${sync}`);
    didNotRun(r, 'items_length', `law items_length, action go: the condition returned 1. ${sync}`);

    // The Condition case under the command: exit 0, and the JSON file lists it as passed (02.3).
    const c = await runCommandJson(copyFixture('la/condition', runner), ['--law=condition']);
    expectExit(c, 0);
    assert.deepEqual(
      c.report?.laws.map((l) => [l.name, l.status]),
      [['condition', 'passed']],
    );
  });
}

export function laValues(runner: Runner): void {
  test(`LA-5: values from the setup and earlier actions under ${runner}`, async () => {
    const r = await runAll('values', runner, { LEXLEGIS_SEED: '1' });
    expectExit(r, 1);
    assert.equal(recordOf(r, 'orders').state, 'passed');
    const sync = 'A computed list must return an array synchronously';
    didNotRun(r, 'set_list', `law set_list, action pick, input v: the computed list returned an object (Set). ${sync}`);
    didNotRun(r, 'undefined_list', `law undefined_list, action pick, input v: the computed list returned undefined. ${sync}`);
    didNotRun(r, 'promise_list', `law promise_list, action pick, input v: the computed list returned a promise. ${sync}`);
  });
}

export function laIdentity(runner: Runner): void {
  test(`LA-6: declarations stay the same in every run, and the Changed declaration case, under ${runner}`, async () => {
    const r = await runAll('identity', runner);
    expectExit(r, 1);
    const why = 'The declarations must be the same in every run. A value that changes belongs in Gen.choice(() => ...)';
    const changed = (law: string, what: string) => didNotRun(r, law, `law ${law}, actions(): ${what}. ${why}`);
    changed('changed_declaration', 'action go was go(n: Gen.int(0, 10)) in the first run, now go(n: Gen.int(0, 11))');
    changed('names', 'the actions were [a] in the first run, now [b]');
    changed('order', 'the actions were [a, b] in the first run, now [b, a]');
    changed('input_name', 'action go was go(n: Gen.bool()) in the first run, now go(m: Gen.bool())');
    changed('kind', 'action go was go(n: Gen.bool()) in the first run, now go(n: Gen.string())');
    changed('list_length', 'action go was go(n: Gen.choice(2 values)) in the first run, now go(n: Gen.choice(3 values))');
    changed('fixed_to_computed', 'action go was go(n: Gen.choice(1 values)) in the first run, now go(n: Gen.choice(function))');
    changed('when', 'action go was go() in the first run, now go().when(...)');
    assert.equal(recordOf(r, 'computed_length').state, 'passed');
    assert.equal(recordOf(r, 'fixed_new_objects').state, 'passed');

    // The Changed declaration case under the command: exit 2 and no JSON file (02.3).
    const c = await runCommandJson(copyFixture('la/identity', runner), ['--law=changed_declaration']);
    expectExit(c, 2);
    assert.equal(c.report, undefined);
    assert.ok(c.stderr.includes(`lexlegis: law changed_declaration did not run: ${PREFIX}law changed_declaration, actions():`), c.stderr);
  });
}

// LA-9: la-discovery.*.test.ts
export function laDiscovery(runner: Runner): void {
  test(`LA-9: the command finds the law files under laws/ with the five endings, under ${runner}`, async () => {
    const p = copyFixture('la/discovery', runner);
    const c = await runCommandJson(p);
    expectExit(c, 0);
    // One law for each ending, at any depth. The abstract base class and the support module give no law.
    assert.deepEqual(
      c.report?.laws.map((l) => [l.name, l.status]),
      [['cjs', 'passed'], ['js', 'passed'], ['mjs', 'passed'], ['mts', 'passed'], ['top', 'passed']],
    );
    // Neither the .test.cts file nor the file outside laws/ was loaded.
    assert.deepEqual(outLines(c, 'loaded'), []);
  });

  test(`LA-9: a plain test in a law file exits with 2, under ${runner}`, async () => {
    const p = copyFixture('la/discovery', runner);
    const from = runner === 'node' ? 'node:test' : 'vitest';
    writeFileSync(join(p.dir, 'laws', 'plain.test.ts'), `import { test } from '${from}';\n\ntest('plain', () => {});\n`);
    const c = await runCommandJson(p);
    expectExit(c, 2);
    assert.equal(c.report, undefined);
    assert.ok(c.stderr.includes('test plain in laws/plain.test.ts passed and has no record'), c.stderr);
  });

  test(`LA-9: a law file with an enum fails to load under node:test and runs under Vitest, under ${runner}`, async () => {
    const p = copyFixture('la/discovery', runner);
    const law = `import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/${runner}';

enum Size { Small }

class EnumLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c: C) {
    c.verify(Size.Small === 0, 'enum value');
  }
}

lawTest(() => new EnumLaw());
`;
    writeFileSync(join(p.dir, 'laws', 'enum.test.ts'), law);
    const c = await runCommandJson(p);
    if (runner === 'node') {
      expectExit(c, 2);
      assert.equal(c.report, undefined);
      assert.ok(c.stderr.includes('the law file laws/enum.test.ts failed to load'), c.stderr);
    } else {
      expectExit(c, 0);
      assert.ok(c.report?.laws.some((l) => l.name === 'enum' && l.status === 'passed'), c.stdout);
    }
  });
}

export function laName(runner: Runner): void {
  test(`LA-7: law names under ${runner}`, async () => {
    const r = await runAll('name', runner);
    expectExit(r, 1);
    const names = r.records.map((x) => x.law).sort();
    assert.deepEqual(names, ['balance_never', 'balance_never_negative', 'bylaw', 'http_retry', 'login_test', 'o_auth2_token', 'wallet']);
    assert.ok(r.records.every((x) => x.state === 'passed'));
    failedToLoad(r, `${PREFIX}class Law: the law name is empty, because the class name is only Law`);
    failedToLoad(r, `${PREFIX}the law class has no name. Declare it as a named class, for example class WalletLaw extends Law`);
    failedToLoad(r, `${PREFIX}class Bad$Law: a law class name can hold only ASCII letters, digits and _`);
    failedToLoad(r, `${PREFIX}class ÜberLaw: a law class name can hold only ASCII letters, digits and _`);
  });
}

export function laRegister(runner: Runner): void {
  test(`LA-8: register a law with lawTest under ${runner}`, async () => {
    const p = copyFixture('la/register', runner);
    // The wrong entry point for this runner.
    const other = runner === 'node' ? 'vitest' : 'node';
    writeFileSync(
      join(p.dir, 'laws', 'wrong-entry.test.ts'),
      `import { lawTest } from '@quodlex/lexlegis/${other}';\nimport { OkLaw } from './base.ts';\nclass WrongEntryLaw extends OkLaw {}\nlawTest(() => new WrongEntryLaw());\n`,
    );
    const r = await runRunner(p, { files: lawFiles(p) });
    expectExit(r, 1);
    assert.equal(recordOf(r, 'first').state, 'passed');
    assert.equal(recordOf(r, 'second').state, 'passed');
    // Vitest has a testTimeout of 100 ms here, and the slow law takes longer.
    assert.equal(recordOf(r, 'slow').state, 'passed');
    const inside = recordOf(r, 'inside_describe');
    assert.equal(inside.state, 'failed');
    assert.match(output(r), /inside_describe/);
    // A failed law shows its failure text and the seed.
    assert.equal(recordOf(r, 'fails').state, 'failed');
    assert.match(output(r), /fails on purpose/);
    assert.match(output(r), /LEXLEGIS_SEED=\d+/);
    failedToLoad(r, `${PREFIX}lawTest needs a function that returns a new law object, got "wallet"`);
    const wrong =
      runner === 'node'
        ? 'lawTest from @quodlex/lexlegis/vitest runs outside Vitest. Import lawTest from @quodlex/lexlegis/node'
        : 'lawTest from @quodlex/lexlegis/node runs under Vitest. Import lawTest from @quodlex/lexlegis/vitest';
    failedToLoad(r, PREFIX + wrong);
    assert.ok(!r.records.some((x) => x.law === 'wrong_entry'));
  });

  if (runner === 'node') {
    test('LA-8: the core entry point loads neither node:test nor vitest', () => {
      const p = copyFixture('la/register', runner);
      const script = `
        import { registerHooks } from 'node:module';
        const seen = [];
        registerHooks({ resolve(s, c, next) { seen.push(s); return next(s, c); } });
        await import('@quodlex/lexlegis');
        console.log(JSON.stringify(seen));`;
      const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: p.dir, encoding: 'utf8' });
      assert.equal(r.status, 0, r.stderr);
      const seen = JSON.parse(r.stdout) as string[];
      assert.ok(seen.includes('@quodlex/lexlegis'), r.stdout);
      assert.ok(!seen.some((s) => s === 'node:test' || s === 'vitest' || s.startsWith('vitest/')), r.stdout);
    });
  }
}

/** `runs_zero` -> `RunsZeroLaw`: the fixtures name their factory files by class. */
const className = (law: string) => `${law.replace(/(^|_)([a-z])/g, (_, __, ch: string) => ch.toUpperCase())}Law`;

export function laOptional(runner: Runner): void {
  test(`LA-10: optional methods and limits under ${runner}`, async () => {
    const r = await runAll('optional', runner);
    expectExit(r, 1);
    const want = (shown: string) => `it must return a safe integer of 1 or more, got ${shown}`;
    const limits: [string, string][] = [
      ['runs_zero', `runs(): ${want('0')}`],
      ['runs_negative', `runs(): ${want('-1')}`],
      ['runs_fraction', `runs(): ${want('1.5')}`],
      ['runs_nan', `runs(): ${want('NaN')}`],
      ['runs_infinity', `runs(): ${want('Infinity')}`],
      ['runs_string', `runs(): ${want('"10"')}`],
      ['runs_bigint', `runs(): ${want('10n')}`],
      ['runs_async', `runs(): ${want('a promise')}`],
      ['max_actions_zero', `maxActions(): ${want('0')}`],
      ['runs_throws', 'runs(): it threw Error: runs boom'],
      ['max_actions_throws', 'maxActions(): it threw Error: max boom'],
      ['rejections_throws', 'rejections(): it threw Error: rejections boom'],
      ['rejections_not_array', 'rejections(): it must return an array of error classes, got a function'],
      ['rejections_undefined', 'rejections(): entry 0 must be an error class, got undefined'],
      ['rejections_string', 'rejections(): entry 0 must be an error class, got "Rejection"'],
      ['rejections_instance', 'rejections(): entry 0 must be an error class, got an object (Rejection)'],
      ['rejections_error', 'rejections(): entry 0 is Error itself, which would accept almost every thrown value. Name a subclass'],
    ];
    for (const [law, message] of limits) {
      didNotRun(r, law, `law ${law}, ${message}`);
      // Registration and test start only: no run started, and no hook (unit 04.1).
      assert.equal(outLines(r, `factory-${className(law)}`).length, 2, law);
      assert.deepEqual(outLines(r, `hooks-${className(law)}`), [], law);
    }
    didNotRun(r, 'rejections_later', 'law rejections_later, rejections(): it must return an array of error classes, got "Rejection"');
    assert.equal(outLines(r, 'factory-RejectionsLaterLaw').length, 3, 'the error came in the first run');
    assert.deepEqual(outLines(r, 'hooks-RejectionsLaterLaw'), ['before', 'given', 'after']);
    didNotRun(r, 'runs_field', 'law runs_field, runs(): runs must be a method such as runs() { ... }, got 10');
    didNotRun(r, 'before_run_field', 'law before_run_field, beforeRun(): beforeRun must be a method such as beforeRun() { ... }, got 5');
    assert.deepEqual([recordOf(r, 'arrow_runs').state, recordOf(r, 'arrow_runs').runs], ['passed', 2]);
    assert.deepEqual([recordOf(r, 'inherited_runs').state, recordOf(r, 'inherited_runs').runs], ['passed', 2]);
  });
}

export function laConfigError(runner: Runner): void {
  test(`LA-12: explain a wrong declaration under ${runner}`, async () => {
    const r = await runAll('config-error', runner);
    expectExit(r, 1);
    const why = 'A promise here often means a missing await';
    didNotRun(r, 'verify_promise', `law verify_promise, check: c.verify needs true or false as its first argument, got a promise. ${why}`);
    didNotRun(r, 'verify_number', `law verify_number, check: c.verify needs true or false as its first argument, got 1. ${why}`);
    didNotRun(r, 'verify_caught', `law verify_caught, check: c.verify needs true or false as its first argument, got "yes". ${why}`);
    // The error came in the first run: registration, test start and one run. No repeat and no shrinking (05.3).
    assert.equal(outLines(r, 'factory-verify_promise').length, 3);
    assert.equal(recordOf(r, 'verify_promise').runs, undefined);
    // afterRun ran after the configuration error in the run (unit 04.1).
    assert.deepEqual(outLines(r, 'hooks-VerifyPromiseLaw'), ['before', 'given', 'after']);
    // The test fails, and the output never calls the law passed.
    assert.ok(output(r).includes(`${PREFIX}law verify_number, check:`), output(r));

    // The command exits with 2, names each law and writes no JSON file (plan 06).
    const c = await runCommandJson(copyFixture('la/config-error', runner));
    expectExit(c, 2);
    assert.equal(c.report, undefined);
    for (const law of ['verify_promise', 'verify_number', 'verify_caught']) {
      assert.ok(c.stderr.includes(`lexlegis: law ${law} did not run: ${PREFIX}law ${law}, check:`), c.stderr);
    }
  });
}

/** The type tests of LA-1 and LA-2: `tsc` on a fixture with `@ts-expect-error` lines. */
export function laTypes(): void {
  test('LA-1, LA-2: tsc refuses a missing method and a wrong input name or type', () => {
    const root = join(import.meta.dirname, '..');
    const tsc = join(root, 'node_modules', 'typescript', 'bin', 'tsc');
    const r = spawnSync(process.execPath, [tsc, '--noEmit', '-p', join(root, 'test', 'fixtures', 'la', 'types')], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    // The fixture holds the expected errors.
    assert.match(readFileSync(join(root, 'test', 'fixtures', 'la', 'types', 'laws', 'types.test.ts'), 'utf8'), /@ts-expect-error/);
  });
}

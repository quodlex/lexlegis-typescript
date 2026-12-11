import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyFixture, expectExit, outLines, processesOf, runCommand, type Project, type RunResult, type Runner } from '../helpers/project.ts';

// Integration cases of the reporting PRD that run the lexlegis command (plan 06, units 06.2 to 06.6).
// Most cases use test/fixtures/rp/cases/ and keep only the law files of the case.

export const MAX = '9223372036854775807';

/** The fixture rp/cases with only the law files `keep` (names without `.test.ts`, or with another ending). */
export function project(runner: Runner, keep: string[]): Project {
  const p = copyFixture('rp/cases', runner);
  const laws = join(p.dir, 'laws');
  const wanted = new Set(keep.map((k) => (k.includes('.') ? k : `${k}.test.ts`)));
  for (const f of readdirSync(laws)) if (f.includes('.test.') && !wanted.has(f)) rmSync(join(laws, f));
  assert.equal(readdirSync(laws).filter((f) => f.includes('.test.')).length, wanted.size, `missing case files in ${[...wanted]}`);
  return p;
}

/** Runs the command with `--runner=<runner>` and LEXLEGIS_SEED=1, unless `env` sets it. */
export const cmd = (p: Project, args: string[] = [], env: Record<string, string> = {}) =>
  runCommand(p, [`--runner=${p.runner}`, ...args], { env: { LEXLEGIS_SEED: '1', ...env } });

export const has = (text: string, part: string) => assert.ok(text.includes(part), `lacks ${JSON.stringify(part)}:\n${text}`);
export const lacks = (text: string, part: string) => assert.ok(!text.includes(part), `holds ${JSON.stringify(part)}:\n${text}`);
const both = (r: RunResult) => `--- stdout\n${r.stdout}\n--- stderr\n${r.stderr}`;
/** Exit code 2 with each cause on standard error. */
export function incomplete(r: RunResult, ...causes: (string | RegExp)[]): void {
  expectExit(r, 2);
  for (const c of causes) {
    if (typeof c === 'string') assert.ok(r.stderr.includes(c), `stderr lacks ${JSON.stringify(c)}\n${both(r)}`);
    else assert.match(r.stderr, c, both(r));
  }
}
/** No law ran its setup (each fixture law notes `given`). */
export const noLawRan = (r: RunResult) => assert.deepEqual(outLines(r, 'given'), [], both(r));
const exists = (path: string) => {
  try {
    statSync(path);
    return true;
  } catch {
    return false;
  }
};
const vitestConfig = (p: Project, text: string) => writeFileSync(join(p.dir, 'vitest.config.mjs'), text);
const vitestOnly = (runner: Runner) => (runner === 'vitest' ? {} : { skip: 'Vitest only' });
const nodeOnly = (runner: Runner) => (runner === 'node' ? {} : { skip: 'node:test only' });
/** The pids of processes that still run with the OUT of `r`, after a short wait for them to end. */
async function remaining(r: RunResult): Promise<number[]> {
  for (let i = 0; i < 20; i++) {
    const left = processesOf(r.out);
    if (left.length === 0) return left;
    await new Promise((res) => setTimeout(res, 100));
  }
  return processesOf(r.out);
}

// RP-1 and RP-2: rp-command.*.test.ts
export function rpCommand(runner: Runner): void {
  test(`RP-2: the faulty wallet exits with 1, the replay repeats it, and the fixed wallet exits with 0, under ${runner}`, async () => {
    const p = copyFixture('foundation/wallet', runner);
    const bad = await runCommand(p, [`--runner=${runner}`], { env: { WALLET_BUG: '1' } });
    expectExit(bad, 1);
    const head = /^FAILED balance_never_negative \(check\), seed ([0-9]+), [0-9]+ runs$/m.exec(bad.stdout);
    assert.ok(head, bad.stdout);
    has(bad.stdout, '  balance is -1\n');
    const steps = bad.stdout.split('\n').filter((l) => /^ {2}[0-9]+\. /.test(l));
    assert.match(steps.at(-1) ?? '', /^ {2}[0-9]+\. withdraw\(amount: [0-9]+\)$/, bad.stdout);
    has(bad.stdout, `replay: LEXLEGIS_SEED=${head[1]} npx --no -- lexlegis --law=balance_never_negative --runner=${runner}`);
    // The reported seed gives the same steps.
    const again = await runCommand(p, [`--runner=${runner}`], { env: { WALLET_BUG: '1', LEXLEGIS_SEED: head[1] ?? '' } });
    expectExit(again, 1);
    assert.equal(again.stdout, bad.stdout);
    const good = await runCommand(p, [`--runner=${runner}`]);
    expectExit(good, 0);
    assert.match(good.stdout, /^PASSED balance_never_negative, seed [0-9]+, 500 runs\n\n1 law: 1 passed, 0 failed\. No failure was found\. Exit 0\.\n$/);
    assert.equal(good.stderr, '');
  });

  test(`RP-2: reasons check, error and vacuous each exit with 1, and the record links to the test in describe, under ${runner}`, async () => {
    for (const law of ['a-fails', 'error', 'vacuous']) {
      const r = await cmd(project(runner, ['a-passes', law, `describe-${runner}`]));
      expectExit(r, 1);
      assert.equal(r.stderr, '');
    }
    const r = await cmd(project(runner, ['a-passes', `describe-${runner}`]));
    expectExit(r, 0);
    has(r.stdout, 'PASSED grouped, seed 1');
  });

  test(`RP-2: laws in .test.mts and .test.cjs files run, and application output stays off standard output, under ${runner}`, async () => {
    const r = await cmd(project(runner, ['mts.test.mts', 'cjs.test.cjs', 'noisy']));
    expectExit(r, 0);
    for (const law of ['cjs', 'mts', 'noisy']) has(r.stdout, `PASSED ${law}, seed 1`);
    lacks(r.stdout, 'APPLICATION');
  });

  test(`RP-2: a law file whose name holds glob characters runs, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    const names = ['w (v2)', 'a[1]', 'a+(b)'];
    for (const [i, name] of names.entries()) {
      writeFileSync(join(p.dir, 'laws', `${name}.test.ts`), readFileSync(join(p.dir, 'laws', 'a-passes.test.ts'), 'utf8').replaceAll('APassesLaw', `Glob${i}Law`));
    }
    const r = await cmd(p);
    expectExit(r, 0);
    for (const i of names.keys()) has(r.stdout, `PASSED glob${i}, seed 1`);
  });

  test(`RP-2: the command removes inherited internal values and passes LEXLEGIS_SEED unchanged, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    const r = await cmd(p, [], { LEXLEGIS_LAW: 'other', LEXLEGIS_REPORT_DIR: join(p.dir, 'missing'), LEXLEGIS_SEED: '007' });
    expectExit(r, 0);
    has(r.stdout, 'PASSED a_passes, seed 7, 3 runs');
  });

  test(`RP-2: the runner choice from package.json, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    const pkg = join(p.dir, 'package.json');
    // A law of the other runner's entry point fails to load, so exit 0 shows which runner ran.
    writeFileSync(pkg, JSON.stringify({ type: 'module', devDependencies: runner === 'vitest' ? { vitest: '5' } : { other: '1' } }));
    expectExit(await runCommand(p, []), 0);
    if (runner === 'node') {
      rmSync(pkg);
      expectExit(await runCommand(p, []), 0);
    } else {
      writeFileSync(pkg, JSON.stringify({ type: 'module', dependencies: { vitest: '5' } }));
      expectExit(await runCommand(p, []), 0);
    }
    writeFileSync(pkg, '{ not json');
    const bad = await runCommand(p, []);
    incomplete(bad, 'package.json is not valid JSON');
    noLawRan(bad);
    // With --runner, the command does not read package.json for the choice. Node.js itself then refuses the file.
    const given = await runCommand(p, [`--runner=${runner}`]);
    expectExit(given, 2);
    lacks(given.stderr, 'package.json is not valid JSON');
  });

  test('RP-2: npx --no -- lexlegis and npm exec keep exit code 2, and npx --no without the package exits with 1', nodeOnly(runner), async () => {
    const p = project('node', ['a-passes']);
    for (const [command, args] of [['npx', ['--no', '--', 'lexlegis', 'extra']], ['npm', ['exec', '--', 'lexlegis', 'extra']]] as const) {
      const r = await runCommand(p, [...args], { command });
      expectExit(r, 2);
      has(r.stderr, 'usage: lexlegis');
    }
    // Outside the project, so npx finds no lexlegis bin in a parent directory.
    const empty = mkdtempSync(join(tmpdir(), 'lexlegis-empty-'));
    writeFileSync(join(empty, 'package.json'), '{}');
    const none = await runCommand({ dir: empty, runner: 'node' }, ['--no', '--', 'lexlegis'], { command: 'npx' });
    expectExit(none, 1);
    assert.ok(!exists(join(empty, 'node_modules')));
  });

  test('RP-2: the command imports vitest/node only in the Vitest driver, and only when it runs', nodeOnly(runner), () => {
    const dist = join(import.meta.dirname, '..', '..', 'dist', 'cli');
    for (const f of readdirSync(dist).filter((n) => n.endsWith('.js'))) {
      const text = readFileSync(join(dist, f), 'utf8');
      assert.doesNotMatch(text, /^import [^;]*from ['"]vitest/m, f);
      if (f !== 'vitest-runner.js') lacks(text, "import('vitest");
    }
  });

  test('RP-2: the command keeps the Vitest configuration: an alias, testTimeout and a custom reporter that does not run', vitestOnly(runner), async () => {
    const p = project('vitest', ['slow']);
    mkdirSync(join(p.dir, 'lib'));
    writeFileSync(join(p.dir, 'lib', 'name.ts'), "export const name = 'aliased';\n");
    writeFileSync(
      join(p.dir, 'laws', 'alias.test.ts'),
      "import { lawTest } from '@quodlex/lexlegis/vitest';\nimport { name } from '#lib/name.ts';\nimport { note, OkLaw } from './base.ts';\n" +
        'class AliasLaw extends OkLaw {}\nnote("alias", name);\nlawTest(() => new AliasLaw());\n',
    );
    vitestConfig(
      p,
      "import { fileURLToPath } from 'node:url';\nexport default { resolve: { alias: { '#lib': fileURLToPath(new URL('./lib', import.meta.url)) } },\n" +
        "  test: { testTimeout: 1000, reporters: [{ onTestRunEnd() { process.stdout.write('CUSTOM REPORTER\\n'); } }] } };\n",
    );
    const r = await cmd(p);
    expectExit(r, 0);
    has(r.stdout, 'PASSED slow, seed 1, 1 run');
    has(r.stdout, 'PASSED alias, seed 1');
    assert.deepEqual(outLines(r, 'alias').slice(0, 1), ['aliased']);
    lacks(r.stdout, 'CUSTOM REPORTER');
  });
}

// RP-3: rp-did-not-run.*.test.ts
export function rpDidNotRun(runner: Runner): void {
  test(`RP-3: the No laws case, under ${runner}`, async () => {
    const p = project(runner, []);
    const json = join(p.dir, 'report.json');
    const empty = await cmd(p, [`--json=${json}`]);
    incomplete(empty, 'no law file in laws/');
    assert.equal(empty.stdout, '');
    assert.ok(!exists(json));
    rmSync(join(p.dir, 'laws'), { recursive: true });
    incomplete(await cmd(p), 'no law file in laws/');
  });

  test(`RP-3: a broken link under laws/ names the file and exits with 2, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    symlinkSync(join(p.dir, 'missing.ts'), join(p.dir, 'laws', 'broken.test.ts'));
    incomplete(await cmd(p), 'lexlegis: cannot read the law file laws/broken.test.ts: ENOENT');
  });

  test(`RP-3: a laws/ that cannot be read exits with 2 and not 1, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    chmodSync(join(p.dir, 'laws'), 0o000);
    try {
      incomplete(await cmd(p), /^lexlegis: EACCES: permission denied, scandir '.*laws'$/m);
    } finally {
      chmodSync(join(p.dir, 'laws'), 0o755);
    }
  });

  test(`RP-3: a law file that is a link runs and passes, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    const laws = join(p.dir, 'laws');
    renameSync(join(laws, 'a-passes.test.ts'), join(laws, 'a-passes.law.ts'));
    symlinkSync('a-passes.law.ts', join(laws, 'link.test.ts'));
    const r = await cmd(p);
    expectExit(r, 0);
  });

  test(`RP-3: a law file in a linked folder under laws/ runs, under ${runner}`, async () => {
    const p = project(runner, ['a-fails']);
    const shared = join(p.dir, 'shared');
    mkdirSync(shared);
    for (const f of ['a-fails.test.ts', 'base.ts']) renameSync(join(p.dir, 'laws', f), join(shared, f));
    symlinkSync('../shared', join(p.dir, 'laws', 'shared'));
    const r = await cmd(p);
    expectExit(r, 1);
    has(r.stdout, 'FAILED a_fails (check), seed 1, ');
  });

  test(`RP-3: the Partial run case: a partial run keeps the failure and its seed and writes no JSON file, under ${runner}`, async () => {
    const p = project(runner, ['a-fails', 'b-broken']);
    const json = join(p.dir, 'report.json');
    const r = await cmd(p, [`--json=${json}`]);
    incomplete(r, 'law b_broken did not run: lexlegis: configuration error:');
    assert.ok(!exists(json));
    has(r.stdout, 'FAILED a_fails (check), seed 1, ');
    has(r.stdout, 'replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=a_fails');
    has(r.stdout, '\nDID NOT RUN b_broken, seed 1\n  lexlegis: configuration error:');
    has(r.stdout, '2 laws: 0 passed, 1 failed, 1 did not run. Incomplete: other laws can be missing. Exit 2.\n');
  });

  test(`RP-3: a hook failure keeps its content, and no escape character from lexlegis text reaches a stream, under ${runner}`, async () => {
    const r = await cmd(project(runner, ['hook']));
    incomplete(r, 'law hook_fails did not run: lexlegis: hook failure: law hook_fails, afterRun, run 1: Error: connection \\x1b[31mlost');
    has(r.stdout, 'DID NOT RUN hook_fails, seed 1\n  lexlegis: hook failure: law hook_fails, afterRun, run 1: Error: connection \\x1b[31mlost');
    lacks(r.stdout + r.stderr, '\u001b');
  });

  test(`RP-3: a test process that ends during a law leaves a started record, under ${runner}`, async () => {
    const r = await cmd(project(runner, runner === 'node' ? ['kill', 'exit'] : ['kill']));
    incomplete(r, 'law killed did not finish, seed 1: the test process ended');
    if (runner === 'node') has(r.stderr, 'law exit did not finish, seed 1');
    has(r.stdout, 'DID NOT RUN killed, seed 1\n  the test process ended or the runner stopped the test before the law finished');
  });

  test(`RP-3: a skipped or todo test, a test that is not a law, and test.only, under ${runner}`, async () => {
    incomplete(await cmd(project(runner, [`skip-${runner}`])), 'test skipped in laws/skip-', 'test later in laws/skip-');
    const plain = await cmd(project(runner, [`plain-${runner}`]));
    incomplete(plain, `test plain passes in laws/plain-${runner}.test.ts passed and has no record`, 'test plain fails in', 'plain boom');
    // Each law runs, or the code is 2.
    expectExit(await cmd(project(runner, [`only-${runner}`])), 2);
  });

  test(`RP-3: law files that fail to load or report no test, under ${runner}`, async () => {
    const files = ['syntax', 'top', 'missing', 'bad-name', 'top-exit', 'nothing'];
    const r = await cmd(project(runner, ['a-passes', ...files]));
    incomplete(r, ...files.map((f) => new RegExp(`the law file laws/${f}\\.test\\.ts (failed to load|has no record)`)));
    // The runner error appears.
    has(r.stderr, 'top level boom');
    has(r.stderr, 'no-such-module');
    has(r.stdout, 'PASSED a_passes');
  });

  test(`RP-3: a foreign record and a record that cannot be read, under ${runner}`, async () => {
    incomplete(await cmd(project(runner, ['foreign'])), 'the record of law foreign names test foreign in foreign/foreign.test.ts, which the runner did not report');
    incomplete(await cmd(project(runner, ['garbage'])), /the record garbage\.json cannot be read/);
  });

  test(`RP-3: a test filter in NODE_OPTIONS stops the command before any law runs, under ${runner}`, async () => {
    const p = project(runner, ['a-passes', 'b-fails']);
    for (const option of ['--test-name-pattern=a_passes', '--test-skip-pattern=b', '--test-only', '--test-shard=1/2']) {
      const r = await cmd(p, [], { NODE_OPTIONS: option });
      incomplete(r, `NODE_OPTIONS holds ${option.split('=')[0]}`);
      noLawRan(r);
    }
  });

  test(`RP-3: an error outside a test after a law failed in the same file exits with 2, under ${runner}`, async () => {
    const r = await cmd(project(runner, ['fails-then-timer']));
    incomplete(r, runner === 'node' ? 'the law file laws/fails-then-timer.test.ts failed to load, or the runner reported an error outside a test' : 'the runner reported an error outside a test', 'late timer');
    has(r.stdout, 'FAILED early_fails (check), seed 1, ');
  });

  test('RP-3: a law that fails and a later test that ends the process', nodeOnly(runner), async () => {
    incomplete(await cmd(project('node', ['exit-later'])), 'the law file laws/exit-later.test.ts failed to load, or the runner reported an error outside a test');
  });

  test('RP-3: Vitest settings: retry does not repeat a law, laws never run concurrently, and exclude, a setup file, projects and a configuration that throws', vitestOnly(runner), async () => {
    const p = project('vitest', ['a-fails']);
    // A law is never retried: a retry would draw a new seed and could hide the failure.
    vitestConfig(p, 'export default { test: { retry: 1 } };\n');
    const retried = await cmd(p);
    expectExit(retried, 1);
    has(retried.stdout, 'FAILED a_fails (check), seed 1, ');
    // A law never runs concurrently: another law's expect calls would count as this law's verification.
    for (const config of ['export default {};\n', 'export default { test: { sequence: { concurrent: true } } };\n']) {
      const q = project('vitest', ['concurrent-vitest']);
      vitestConfig(q, config);
      const concurrent = await cmd(q);
      expectExit(concurrent, 1);
      has(concurrent.stdout, 'FAILED idle (vacuous)');
      has(concurrent.stdout, 'PASSED busy, seed 1');
    }
    vitestConfig(p, "export default { test: { exclude: ['**/a-fails.test.ts', '**/node_modules/**'] } };\n");
    incomplete(await cmd(p), 'the law file laws/a-fails.test.ts has no record and no test');
    writeFileSync(join(p.dir, 'setup.mjs'), "throw new Error('setup boom');\n");
    vitestConfig(p, "export default { test: { setupFiles: ['./setup.mjs'] } };\n");
    incomplete(await cmd(p), 'the law file laws/a-fails.test.ts failed to load', 'setup boom');
    vitestConfig(p, "export default { test: { projects: [{ test: { name: 'one' } }] } };\n");
    const projects = await cmd(p);
    incomplete(projects, 'does not support Vitest projects');
    noLawRan(projects);
    vitestConfig(p, "throw new Error('config boom');\n");
    incomplete(await cmd(p), 'the runner cannot start or failed', 'config boom');
  });

  test('RP-3: Vitest runs exactly the law files: a folder name with glob characters, and the settings dir and includeSource', vitestOnly(runner), async () => {
    const p = project('vitest', ['a-passes']);
    const group = join(p.dir, 'laws', '(group)');
    mkdirSync(group);
    writeFileSync(
      join(group, 'grouped.test.ts'),
      "import { lawTest } from '@quodlex/lexlegis/vitest';\nimport { OkLaw } from '../base.ts';\nclass GroupedLaw extends OkLaw {}\nlawTest(() => new GroupedLaw());\n",
    );
    const grouped = await cmd(p);
    expectExit(grouped, 0);
    has(grouped.stdout, 'PASSED grouped, seed 1');
    // A dir setting moves the base of include, and includeSource adds tests that are not laws.
    mkdirSync(join(p.dir, 'lib'));
    writeFileSync(join(p.dir, 'lib', 'inline.ts'), "if (import.meta.vitest) import.meta.vitest.test('inline', () => {});\n");
    for (const config of ["export default { test: { dir: 'lib' } };\n", "export default { test: { includeSource: ['lib/**/*.ts'] } };\n"]) {
      vitestConfig(p, config);
      const r = await cmd(p);
      expectExit(r, 0);
      has(r.stdout, 'PASSED a_passes, seed 1');
    }
  });
}

// RP-4: rp-duplicate.*.test.ts
export function rpDuplicate(runner: Runner): void {
  test(`RP-4: duplicate law names exit with 2 and are never shown as passed, under ${runner}`, async () => {
    const two = await cmd(project(runner, ['dup-one', 'dup-two', 'a-passes']));
    incomplete(two, /law dup has 2 lawTest calls, a law name must be unique: laws\/dup-(one|two)\.test\.ts, laws\/dup-(one|two)\.test\.ts/);
    lacks(two.stdout, 'dup');
    // Each dup test is linked to its own file: a test given the wrong file would leave a record with no reported test.
    lacks(two.stderr, 'which the runner did not report');
    lacks(two.stderr, 'has no record');
    assert.equal(two.stderr.match(/^lexlegis: /gm)?.length, 1, two.stderr);
    incomplete(await cmd(project(runner, ['dup-twice'])), 'law twice has 2 lawTest calls');
    // A filtered law still writes a record with its name.
    incomplete(await cmd(project(runner, ['dup-one', 'dup-two', 'a-passes']), ['--law=a_passes']), 'law dup has 2 lawTest calls');
    // RP-6: a line break in a law file name is escaped on standard error.
    const broken = project(runner, ['dup-one', 'dup-two']);
    renameSync(join(broken.dir, 'laws', 'dup-two.test.ts'), join(broken.dir, 'laws', 'dup\ntwo.test.ts'));
    const escaped = await cmd(broken);
    incomplete(escaped, 'laws/dup\\x0atwo.test.ts');
    lacks(escaped.stderr, 'dup\ntwo');
  });
}

// RP-10: rp-usage.*.test.ts
export function rpUsage(runner: Runner): void {
  test(`RP-10: a usage error exits with 2, prints usage, runs no law and changes no file, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    const json = join(p.dir, 'report.json');
    const old = '{"spec":"0.1","laws":[]}';
    writeFileSync(json, old);
    const wrong = [
      ['--help'],
      ['--color'],
      ['--law=a', '--law=b'],
      ['--law='],
      ['--json'],
      ['--runner=jest'],
      ['--timeout=-1'],
      ['--timeout=1.5'],
      ['--timeout=abc'],
      ['--timeout='],
      ['laws/a-passes.test.ts'],
      ['--law', 'a_passes'],
    ];
    for (const args of wrong) {
      const r = await runCommand(p, [...args, `--json=${json}`, `--runner=${runner}`]);
      incomplete(r, 'usage: lexlegis [--json=<file>] [--law=<name>] [--runner=node|vitest] [--timeout=<seconds>]');
      assert.equal(r.stdout, '', args.join(' '));
      noLawRan(r);
      assert.equal(readFileSync(json, 'utf8'), old);
    }
  });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    test(`RP-10: ${signal} while a law runs exits with 2, leaves no test process and no JSON file, under ${runner}`, async () => {
      const p = project(runner, ['hang']);
      const tmp = mkdtempSync(join(p.dir, 'tmp-'));
      const json = join(p.dir, 'report.json');
      const r = await runCommand(p, [`--runner=${runner}`, `--json=${json}`], {
        env: { TMPDIR: tmp },
        signalWhen: { file: 'hang', signal },
      });
      incomplete(r, 'the command was interrupted');
      has(r.stdout, 'DID NOT RUN hang, seed ');
      assert.ok(!exists(json));
      assert.deepEqual(readdirSync(tmp), [], 'the report directory is removed');
      assert.deepEqual(await remaining(r), []);
    });
  }

  // npx forwards a Ctrl-C to the command that the terminal also sent it, so one Ctrl-C arrives as two SIGINTs.
  test(`RP-10: two SIGINTs at once count as one interrupt and keep the report, under ${runner}`, async () => {
    const p = project(runner, ['hang']);
    const r = await runCommand(p, [`--runner=${runner}`], { signalWhen: { file: 'hang', signal: 'SIGINT', againAfter: 0 } });
    incomplete(r, 'the command was interrupted');
    has(r.stdout, 'DID NOT RUN hang, seed ');
  });

  // A global teardown that never settles makes Vitest's close() wait forever, so the first signal cannot stop the run.
  test(`RP-10: a second SIGTERM ends a command that does not stop with 2 and no report, under ${runner}`, vitestOnly(runner), async () => {
    const p = project(runner, ['hang']);
    writeFileSync(join(p.dir, 'stuck.mjs'), 'export default () => () => new Promise(() => {});\n');
    vitestConfig(p, "export default { test: { globalSetup: ['./stuck.mjs'] } };\n");
    const tmp = mkdtempSync(join(p.dir, 'tmp-'));
    const r = await runCommand(p, [`--runner=${runner}`], { env: { TMPDIR: tmp }, signalWhen: { file: 'hang', signal: 'SIGTERM', againAfter: 1000 } });
    assert.equal(r.code, 2, both(r));
    lacks(r.stdout, 'DID NOT RUN');
    assert.deepEqual(readdirSync(tmp), [], 'the report directory is removed');
  });
}

/** Reads the JSON report. Fails with both streams of the command if it does not exist. */
export function readReport(r: RunResult, path: string): { text: string; json: { spec: string; laws: Record<string, unknown>[] } } {
  assert.ok(exists(path), `no JSON report\n${both(r)}`);
  const text = readFileSync(path, 'utf8');
  return { text, json: JSON.parse(text) as { spec: string; laws: Record<string, unknown>[] } };
}

// RP-5: rp-text.node.test.ts (the text does not depend on the runner)
export function rpText(): void {
  test('RP-5: the text report of a complete execution', async () => {
    const r = await cmd(project('node', ['b-fails', 'a-passes', 'rejected', 'mts.test.mts']));
    expectExit(r, 1);
    // The runs of the rejected law depend on shrinking, so the test reads them from the report.
    const runs = /^FAILED rejected \(check\), seed 1, ([0-9]+) runs$/m.exec(r.stdout)?.[1];
    assert.equal(
      r.stdout,
      [
        'PASSED a_passes, seed 1, 3 runs',
        '',
        'FAILED b_fails (check), seed 1, 2 runs',
        '  BFailsLaw is broken',
        '  no step ran',
        '  replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=b_fails --runner=node',
        '',
        'PASSED mts, seed 1, 3 runs',
        '',
        `FAILED rejected (check), seed 1, ${runs} runs`,
        '  flag is set',
        '  1. refuse() (rejected)',
        '  replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=rejected --runner=node',
        '',
        '4 laws: 2 passed, 2 failed. Exit 1.',
        '',
      ].join('\n'),
    );
    lacks(r.stdout + r.stderr, '\u001b');
    // Without --runner, the replay line has none.
    const plain = await runCommand(project('node', ['b-fails']), [], { env: { LEXLEGIS_SEED: '1' } });
    has(plain.stdout, '  replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=b_fails\n');
    // Each law passes: no failure was found, which is not a proof.
    const pass = await cmd(project('node', ['a-passes']));
    assert.equal(pass.stdout, 'PASSED a_passes, seed 1, 3 runs\n\n1 law: 1 passed, 0 failed. No failure was found. Exit 0.\n');
  });

  test('RP-5: the report after exit code 2 lists the laws with a record and keeps a failure before the stop', async () => {
    const r = await cmd(project('node', ['kept', 'a-passes', 'nothing']));
    expectExit(r, 2);
    const kept = /^DID NOT RUN kept, seed 1\n {2}lexlegis: hook failure: law kept, afterRun, run 2: Error: connection lost\n {2}failure before the stop \(check\), [0-9]+ runs?\n {4}KeptLaw is broken\n {4}no step ran\n {4}replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=kept --runner=node$/m;
    assert.match(r.stdout, kept);
    has(r.stdout, 'PASSED a_passes, seed 1, 3 runs\n\nDID NOT RUN kept');
    assert.match(r.stdout, /\n\n2 laws: 1 passed, 0 failed, 1 did not run\. Incomplete: other laws can be missing\. Exit 2\.\n$/);
    lacks(r.stdout, 'No failure was found');
    // Standard error names the cause of each exit code 2.
    has(r.stderr, 'lexlegis: law kept did not run: lexlegis: hook failure: law kept, afterRun, run 2');
    has(r.stderr, 'lexlegis: the law file laws/nothing.test.ts has no record and no test');
    // A filtered law is not listed.
    const one = await cmd(project('node', ['kept', 'a-passes']), ['--law=kept']);
    lacks(one.stdout, 'a_passes');
    has(one.stdout, '1 law: 0 passed, 0 failed, 1 did not run.');
  });
}

// RP-6: rp-input.node.test.ts
export function rpInput(): void {
  test('RP-6: the text report and the JSON file show the encoding of the record', async () => {
    const p = copyFixture('rp/plain-runner', 'node');
    const json = join(p.dir, 'report.json');
    const r = await cmd(p, [`--json=${json}`, '--law=mapping']);
    expectExit(r, 1);
    for (const part of ['"text":"<a&b>"', '"esc":"a\\u001bb\\u202ec"', '"lone":"x\\ud800"', '"big":9223372036854775807,', ', list: [1,2])']) has(r.stdout, part);
    assert.match(r.stdout, /^ {2}line one\n {2}line \\x1b two$/m);
    lacks(r.stdout + r.stderr, '\u001b');
    lacks(r.stdout + r.stderr, '\u202e');
    const { text, json: report } = readReport(r, json);
    // Valid JSON with the escape of a lone surrogate, and the exact digits of the bigint.
    has(text, '"lone": "x\\ud800"');
    has(text, '"big": 9223372036854775807');
    const law = report.laws[0] as { steps: { input: { v: Record<string, unknown>; list: unknown } }[] };
    assert.equal(law.steps[0]?.input.v.text, '<a&b>');
    assert.deepEqual(law.steps[0]?.input.list, [1, 2]);
  });

  test('RP-6: an escape character in a hook error reaches neither stream of the command', async () => {
    const r = await cmd(project('node', ['hook']));
    expectExit(r, 2);
    has(r.stdout, 'connection \\x1b[31mlost');
    lacks(r.stdout + r.stderr, '\u001b');
  });
}

// RP-7: rp-json.*.test.ts
export function rpJson(runner: Runner): void {
  test(`RP-7: the JSON file has the shape of the specification, under ${runner}`, async () => {
    const p = project(runner, ['b-fails', 'a-passes', 'rejected']);
    const json = join(p.dir, 'report.json');
    const r = await cmd(p, [`--json=${json}`], { LEXLEGIS_SEED: MAX });
    expectExit(r, 1);
    const { text, json: report } = readReport(r, json);
    assert.equal(statSync(json).mode & 0o777, 0o600);
    assert.deepEqual(Object.keys(report), ['spec', 'laws']);
    assert.equal(report.spec, '0.1');
    assert.deepEqual(report.laws.map((l) => l.name), ['a_passes', 'b_fails', 'rejected']);
    assert.deepEqual(report.laws.map((l) => Object.keys(l)), [
      ['name', 'status', 'seed', 'runs'],
      ['name', 'status', 'reason', 'message', 'seed', 'runs', 'steps'],
      ['name', 'status', 'reason', 'message', 'seed', 'runs', 'steps'],
    ]);
    const [pass, fail, rejected] = report.laws;
    assert.deepEqual([pass?.status, pass?.runs], ['passed', 3]);
    assert.deepEqual([fail?.status, fail?.reason, fail?.message, fail?.steps], ['failed', 'check', 'BFailsLaw is broken', []]);
    assert.deepEqual(rejected?.steps, [{ action: 'refuse', input: {}, rejected: true }]);
    // The exact digits of the seed, written as a JSON number.
    assert.equal(text.split(`"seed": ${MAX},`).length, 4, text);
    // The laws and values match the text report.
    has(r.stdout, `FAILED b_fails (check), seed ${MAX}, ${fail?.runs} runs`);
    has(r.stdout, `FAILED rejected (check), seed ${MAX}, ${rejected?.runs} runs`);
    // Without --json, no report file.
    const none = await cmd(p);
    expectExit(none, 1);
    assert.deepEqual(readdirSync(p.dir).filter((f) => f.endsWith('.json') && f !== 'package.json' && f !== 'report.json'), []);
  });
}

// RP-8: rp-json-path.*.test.ts
export function rpJsonPath(runner: Runner): void {
  test(`RP-8: the Other file case: the --json path keeps every file that is not a lexlegis report, under ${runner}`, async () => {
    const p = project(runner, ['a-passes']);
    const at = (name: string) => join(p.dir, name);
    // An old report is replaced.
    writeFileSync(at('old.json'), '{"laws":[],"spec":"0.0"}');
    const ok = await cmd(p, ['--json=old.json']);
    expectExit(ok, 0);
    assert.equal(readReport(ok, at('old.json')).json.spec, '0.1');
    // Other file case, and each other kind of path.
    const { symlinkSync } = await import('node:fs');
    writeFileSync(at('other.txt'), 'keep me');
    writeFileSync(at('bad.json'), '{ not json');
    writeFileSync(at('keys.json'), '{"spec":"0.1","laws":[],"extra":1}');
    mkdirSync(at('dir'));
    symlinkSync(at('old.json'), at('link.json'));
    for (const name of ['other.txt', 'bad.json', 'keys.json', 'dir', 'link.json']) {
      const before = readdirSync(p.dir).sort();
      const r = await cmd(p, [`--json=${name}`]);
      incomplete(r, 'holds something that is not a lexlegis report');
      noLawRan(r);
      assert.deepEqual(readdirSync(p.dir).filter((f) => !f.startsWith('out-')).sort(), before.filter((f) => !f.startsWith('out-')));
    }
    assert.equal(readFileSync(at('other.txt'), 'utf8'), 'keep me');
    // A missing or read-only parent directory.
    const missing = await cmd(p, ['--json=missing/report.json']);
    incomplete(missing, 'is missing or not writable');
    noLawRan(missing);
    const { chmodSync } = await import('node:fs');
    mkdirSync(at('locked'));
    chmodSync(at('locked'), 0o500);
    const locked = await cmd(p, ['--json=locked/report.json']);
    incomplete(locked, 'is missing or not writable');
    noLawRan(locked);
    // RP-6: a line break in the path is escaped on standard error.
    const broken = await cmd(p, ['--json=no\nsuch/report.json']);
    has(broken.stderr, 'no\\x0asuch/report.json');
    lacks(broken.stderr, 'no\nsuch');
  });

  test(`RP-8: a write that fails after the laws ran exits with 2 and leaves no partial file, under ${runner}`, async () => {
    const p = project(runner, ['lock']);
    const dir = join(p.dir, 'reports');
    mkdirSync(dir);
    const r = await cmd(p, [`--json=${join(dir, 'report.json')}`], { JSON_DIR: dir });
    incomplete(r, 'cannot write --json=');
    assert.deepEqual(readdirSync(dir), []);
  });

  test(`RP-8: a file that appears at the --json path while the laws run stays, under ${runner}`, async () => {
    const p = project(runner, ['taken']);
    const path = join(p.dir, 'report.json');
    const r = await cmd(p, [`--json=${path}`], { JSON_PATH: path });
    incomplete(r, 'appeared while the laws ran');
    assert.equal(readFileSync(path, 'utf8'), 'mine');
    assert.deepEqual(readdirSync(p.dir).filter((f) => f.endsWith('.tmp')), []);
  });
}

// RP-9: rp-select.*.test.ts
export function rpSelect(runner: Runner): void {
  test(`RP-9: the Selected law case: --law runs one law, and an unknown name exits with 2, under ${runner}`, async () => {
    const p = project(runner, ['a-passes', 'b-fails']);
    const json = join(p.dir, 'report.json');
    const r = await cmd(p, ['--law=a_passes', `--json=${json}`]);
    expectExit(r, 0);
    assert.equal(r.stdout, 'PASSED a_passes, seed 1, 3 runs\n\n1 law: 1 passed, 0 failed. No failure was found. Exit 0.\n');
    assert.deepEqual(readReport(r, json).json.laws.map((l) => l.name), ['a_passes']);
    // The law that is not selected ran no setup.
    assert.deepEqual([...new Set(outLines(r, 'given'))], ['APassesLaw']);
    const unknown = await cmd(p, ['--law=nope']);
    incomplete(unknown, '--law=nope matches no law. Known laws: a_passes, b_fails');
    noLawRan(unknown);
  });
}

// RP-13: rp-timeout.*.test.ts
export function rpTimeout(runner: Runner): void {
  test(`RP-13: the time limit stops a law that hangs, under ${runner}`, async () => {
    const p = project(runner, ['fails-then-hang']);
    const json = join(p.dir, 'report.json');
    const start = Date.now();
    const r = await cmd(p, ['--timeout=2', `--json=${json}`]);
    const took = Date.now() - start;
    incomplete(r, 'the time limit of 2 seconds was reached');
    assert.ok(took < 12000, `took ${took} ms`);
    has(r.stdout, 'DID NOT RUN hang, seed 1\n  the time limit of 2 seconds was reached before the law finished');
    // The failure of the earlier law stays, with its seed.
    has(r.stdout, 'FAILED a_fails (check), seed 1, ');
    assert.ok(!exists(json));
    assert.deepEqual(await remaining(r), []);
  });

  test(`RP-13: the limit covers the whole run, and 0 means no limit, under ${runner}`, async () => {
    incomplete(await cmd(project(runner, ['two-a', 'two-b']), ['--timeout=3']), 'the time limit of 3 seconds was reached');
    const r = await cmd(project(runner, ['slow']), ['--timeout=0']);
    expectExit(r, 0);
    has(r.stdout, 'PASSED slow, seed 1, 1 run');
  });
}

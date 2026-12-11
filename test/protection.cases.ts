import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyFixture, expectExit, runCommand, type JsonReport, type Project, type RunResult, type Runner } from './helpers/project.ts';

// The law protection PRD (plan 08). The shipped files are read as text: the package has no YAML parser.

const root = join(import.meta.dirname, '..');
export const read = (path: string) => readFileSync(join(root, path), 'utf8');
export const OWNER = '@your-org/law-approvers';
export const workflow = (runner: Runner) => read(`doc/guide/protection/laws-${runner}.yml`);

const escapeRe = (s: string) => s.replace(/[.+^${}()|\\]/g, '\\$&');

/**
 * Whether a code owners pattern matches `path` (relative to the root, no leading slash), by the matching rules of
 * LP-1. Any other pattern form throws.
 */
export function matches(pattern: string, path: string): boolean {
  if (pattern === '*') return true;
  if (!pattern.startsWith('/') || /[?[\]\\!]|\*\*/.test(pattern)) throw new Error(`unknown pattern form: ${pattern}`);
  const p = pattern.slice(1);
  if (p.endsWith('/')) {
    if (p.includes('*')) throw new Error(`unknown pattern form: ${pattern}`);
    return path.startsWith(p);
  }
  const parts = p.split('/');
  if (parts.slice(0, -1).some((x) => x.includes('*'))) throw new Error(`unknown pattern form: ${pattern}`);
  if (!p.includes('*')) return path === p;
  return new RegExp(`^${p.split('*').map(escapeRe).join('[^/]*')}$`).test(path);
}

/** The owners of `path`: the owners of the last matching line, or undefined. */
export function owners(codeowners: string, path: string): string[] | undefined {
  let found: string[] | undefined;
  for (const raw of codeowners.split('\n')) {
    const line = raw.trim();
    if (line === '' || line.startsWith('#')) continue;
    const [pattern = '', ...who] = line.split(/\s+/);
    if (matches(pattern, path)) found = who;
  }
  return found;
}

/** The files of a project, relative to it, without node_modules and the out- and runner-temp- directories of the tests. */
export function projectFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile())
    .map((e) => join(e.parentPath, e.name).slice(dir.length + 1))
    .filter((f) => !f.startsWith('node_modules/') && !/^(out|runner-temp)-[^/]*\//.test(f))
    .sort();
}

/** The paths that do not exist in the protection fixture, as the code owners test names them (LP-1). */
export const ABSENT = ['npm-shrinkwrap.json', '.npmrc', 'vite.config.ts', 'vitest.config.mjs'];

/** The command line of the example workflow, with `${{ runner.temp }}` replaced by `temp`, as npx arguments. */
export function workflowArgs(runner: Runner, temp: string): string[] {
  const lines = workflow(runner)
    .split('\n')
    .filter((l) => /^\s+run: npx /.test(l));
  assert.equal(lines.length, 1, 'one npx line');
  const line = (lines[0] ?? '').trim().slice('run: '.length).replaceAll('${{ runner.temp }}', temp);
  // No shell syntax, so splitting on spaces gives the arguments that the shell would give.
  assert.doesNotMatch(line, /["'`$|&;<>\\*?]/);
  const [npx, ...args] = line.split(/\s+/);
  assert.equal(npx, 'npx');
  return args;
}

/** Runs the command line of the example workflow of the project's runner, with LEXLEGIS_SEED=1 in the test process. */
export async function runWorkflow(p: Project, env: Record<string, string> = {}): Promise<RunResult & { report?: JsonReport }> {
  const temp = mkdtempSync(join(p.dir, 'runner-temp-'));
  const r = await runCommand(p, workflowArgs(p.runner, temp), { command: 'npx', env: { LEXLEGIS_SEED: '1', ...env } });
  const json = join(temp, 'lexlegis.json');
  return existsSync(json) ? { ...r, report: JSON.parse(readFileSync(json, 'utf8')) as JsonReport } : r;
}

/** The protection fixture with the example code owners file and the workflow of `runner` in .github/. */
export function protectionProject(runner: Runner): Project {
  const p = copyFixture('protection/project', runner);
  mkdirSync(join(p.dir, '.github', 'workflows'), { recursive: true });
  writeFileSync(join(p.dir, '.github', 'CODEOWNERS'), read('doc/guide/protection/CODEOWNERS'));
  writeFileSync(join(p.dir, '.github', 'workflows', 'laws.yml'), workflow(runner));
  return p;
}

const statusOf = (r: { report?: JsonReport }, law: string) => r.report?.laws.find((l) => l.name === law);

export function protectionRunner(runner: Runner): void {
  test(`LP-1, LP-2: the protection fixture passes under laws-${runner}.yml, and each protected file has the example owner`, async () => {
    const p = protectionProject(runner);
    const r = await runWorkflow(p);
    expectExit(r, 0);
    assert.equal(statusOf(r, 'balance_never_negative')?.status, 'passed');
    const codeowners = readFileSync(join(p.dir, '.github', 'CODEOWNERS'), 'utf8');
    const files = projectFiles(p.dir);
    assert.ok(files.includes('laws/support/wallet-fake.ts'), files.join('\n'));
    assert.ok(files.includes('vitest.config.ts'), files.join('\n'));
    for (const f of files) assert.deepEqual(owners(codeowners, f), [OWNER], f);
  });

  test(`LP-3: laws-${runner}.yml exits with 0, 1 with the JSON file, and 2 with no JSON file`, async () => {
    const wallet = copyFixture('foundation/wallet', runner);
    const bad = await runWorkflow(wallet, { WALLET_BUG: '1' });
    expectExit(bad, 1);
    // Exit code 1 alone is not enough: npx also exits with 1 when it cannot start the command.
    assert.deepEqual([statusOf(bad, 'balance_never_negative')?.status, statusOf(bad, 'balance_never_negative')?.reason], ['failed', 'check']);
    expectExit(await runWorkflow(wallet), 0);
    const empty = protectionProject(runner);
    rmSync(join(empty.dir, 'laws', 'wallet.test.ts'));
    const none = await runWorkflow(empty);
    expectExit(none, 2);
    assert.equal(none.report, undefined);
  });

  test(`LP-5: a deleted or renamed law file turns exit 1 into 0 under laws-${runner}.yml`, async () => {
    for (const change of ['delete', 'rename'] as const) {
      const p = copyFixture('protection/limits', runner);
      const before = await runWorkflow(p);
      expectExit(before, 1);
      assert.equal(statusOf(before, 'wallet_never_negative')?.status, 'failed');
      const file = join(p.dir, 'laws', 'fail.test.ts');
      if (change === 'delete') rmSync(file);
      else renameSync(file, join(p.dir, 'laws', 'fail.ts'));
      const after = await runWorkflow(p);
      expectExit(after, 0);
      assert.deepEqual(after.report?.laws.map((l) => l.name), ['always_holds'], change);
    }
  });

  if (runner === 'node') {
    test('LP-3: npx --no -- lexlegis passes every option to the command', async () => {
      const p = copyFixture('foundation/wallet', 'node');
      const json = join(mkdtempSync(join(p.dir, 'runner-temp-')), 'lexlegis.json');
      const npx = (...options: string[]) =>
        runCommand(p, ['--no', '--', 'lexlegis', ...options], { command: 'npx', env: { LEXLEGIS_SEED: '1', WALLET_BUG: '1' } });
      const r = await npx('--runner=node', `--json=${json}`, '--law=balance_never_negative', '--timeout=60');
      expectExit(r, 1);
      // The replay line repeats --law and --runner only when the command got them.
      assert.match(r.stdout, /replay: LEXLEGIS_SEED=1 npx --no -- lexlegis --law=balance_never_negative --runner=node$/m);
      assert.equal((JSON.parse(readFileSync(json, 'utf8')) as JsonReport).laws[0]?.status, 'failed');
      const bad = await npx('--timeout=soon');
      expectExit(bad, 2);
      assert.ok(bad.stderr.includes('--timeout is "soon"'), bad.stderr);
    });

    test('LP-5: a changed fake outside laws/ hides the fault and turns exit 1 into 0 under laws-node.yml', async () => {
      const p = copyFixture('protection/limits', 'node');
      expectExit(await runWorkflow(p), 1);
      const store = join(p.dir, 'fakes', 'store.ts');
      writeFileSync(store, readFileSync(store, 'utf8').replace('this.value = v;', 'this.value = Math.max(0, v);'));
      expectExit(await runWorkflow(p), 0);
    });
  } else {
    test('LP-5: an alias in the Vitest configuration replaces the wallet and turns exit 1 into 0 under laws-vitest.yml', async () => {
      const p = copyFixture('protection/limits', 'vitest');
      expectExit(await runWorkflow(p), 1);
      const fixed = join(p.dir, 'src', 'wallet-fixed.ts');
      writeFileSync(
        join(p.dir, 'vitest.config.ts'),
        `export default { resolve: { alias: [{ find: /^\\.\\.\\/src\\/wallet\\.ts$/, replacement: ${JSON.stringify(fixed)} }] } };\n`,
      );
      expectExit(await runWorkflow(p), 0);
    });
  }
}

/** The protected files of the protection fixture, with the two .github/ files that the runner tests add. */
export const fixtureFiles = (): string[] => [
  ...projectFiles(join(root, 'test', 'fixtures', 'protection', 'project')),
  '.github/CODEOWNERS',
  '.github/workflows/laws.yml',
];

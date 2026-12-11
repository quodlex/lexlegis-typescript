import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyFixture, expectExit, runCommand, type Runner } from './helpers/project.ts';

// RP-12: the install guide and the examples of the report guide, run as written (plan 09, units 09.2 and 09.4).

const root = join(import.meta.dirname, '..');
export const read = (file: string) => readFileSync(join(root, file), 'utf8');

/** The fenced code blocks of `language` in a document, each with its final line break. */
export function blocks(file: string, language: string): string[] {
  return read(file)
    .split(`\n\`\`\`${language}\n`)
    .slice(1)
    .map((part) => {
      const end = part.indexOf('\n```\n');
      assert.ok(end >= 0, `${file}: a block without an end`);
      return `${part.slice(0, end)}\n`;
    });
}

const INSTALL = 'doc/guide/install.md';
/** The only commands that the install guide may show. The test runs these and no other text of the guide. */
export const COMMANDS = [
  'npm init -y\nnpm pkg set type=module\n',
  'npm install --save-dev @quodlex/lexlegis\n',
  'npm install --save-dev @quodlex/lexlegis vitest\n',
  'npx --no -- lexlegis\n',
  'npx --no -- lexlegis\n',
];
const NODE_IMPORT = "import { lawTest } from '@quodlex/lexlegis/node';";

/** The law of the install guide for `runner`, and the faulty and fixed lines of step 5. */
export function guideLaw(runner: Runner): { law: string; faulty: string; fixed: string } {
  const code = blocks(INSTALL, 'ts');
  assert.equal(code.length, 4, 'the law, the Vitest import, the faulty line and the fixed line');
  const [law = '', vitestImport = '', faulty = '', fixed = ''] = code;
  assert.equal(law.split(NODE_IMPORT).length, 2, 'the law imports lawTest from @quodlex/lexlegis/node once');
  assert.equal(law.split(faulty).length, 2, 'the law holds the faulty line once');
  return { law: runner === 'node' ? law : law.replace(NODE_IMPORT, vitestImport.trim()), faulty, fixed };
}

const env = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([k]) => k !== 'NODE_TEST_CONTEXT' && !k.startsWith('LEXLEGIS_') && !k.startsWith('VITEST')),
  ) as NodeJS.ProcessEnv;

/** Runs a command line of the guide (no shell syntax) in `dir`, and asserts the exit code. */
function sh(dir: string, line: string, code: number): string {
  const [command = '', ...args] = line.trim().split(/\s+/);
  const r = spawnSync(command, args, { cwd: dir, encoding: 'utf8', env: { ...env(), NO_COLOR: '1' } });
  assert.equal(r.status, code, `${line}: exit ${r.status}, want ${code}\n--- stdout\n${r.stdout}\n--- stderr\n${r.stderr}`);
  return r.stdout;
}

/** `npm pack` of the repository into a new directory outside it. Returns the path of the tarball. */
export function pack(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lexlegis-pack-'));
  const name = sh(root, `npm pack --silent --pack-destination ${dir}`, 0).trim().split('\n').at(-1) ?? '';
  return join(dir, name);
}

/** The Vitest version of the repository, so that the install test does not depend on the latest release. */
const vitestVersion = () => (JSON.parse(read('node_modules/vitest/package.json')) as { version: string }).version;

export function installGuide(runner: Runner): void {
  test(`RP-12: install.md works as written in an empty project with the packed package, under ${runner}`, () => {
    assert.deepEqual(blocks(INSTALL, 'sh'), COMMANDS);
    const { law, faulty, fixed } = guideLaw(runner);
    const tgz = pack();
    // Outside the repository, so nothing of it is found by a parent directory.
    const dir = mkdtempSync(join(tmpdir(), 'lexlegis-install-'));
    for (const line of (COMMANDS[0] ?? '').trim().split('\n')) sh(dir, line, 0);
    // Step 2 with the packed package in place of the release. Vitest comes from the registry, at the version that
    // the repository tests.
    const install = (runner === 'node' ? COMMANDS[1] : COMMANDS[2]) ?? '';
    sh(dir, `${install.replace('@quodlex/lexlegis', tgz).replace(/ vitest$/m, ` vitest@${vitestVersion()}`)} --no-audit --no-fund --prefer-offline`, 0);
    assert.equal(existsSync(join(dir, 'node_modules', 'vitest')), runner === 'vitest');
    if (runner === 'node') {
      // The package loads with no Vitest installed.
      const loaded = sh(dir, `node --input-type=module -e import('@quodlex/lexlegis').then((m)=>import('@quodlex/lexlegis/node').then((n)=>console.log(Object.keys(m).sort().join(),typeof(n.lawTest))))`, 0);
      assert.equal(loaded.trim(), 'C,Gen,Law,action function');
    }
    mkdirSync(join(dir, 'laws'));
    writeFileSync(join(dir, 'laws', 'wallet.test.ts'), law);

    const bad = sh(dir, COMMANDS[3] ?? '', 1);
    assert.match(bad, /^FAILED balance_never_negative \(check\), seed [0-9]+, [0-9]+ runs$/m);
    assert.ok(bad.includes('  balance is -1\n'), bad);
    const steps = bad.split('\n').filter((l) => /^ {2}[0-9]+\. /.test(l));
    assert.match(steps.at(-1) ?? '', /^ {2}[0-9]+\. withdraw\(amount: [0-9]+\)$/, bad);
    // No --runner in the replay line: the command chose the runner from package.json.
    assert.match(bad, /replay: LEXLEGIS_SEED=[0-9]+ npx --no -- lexlegis --law=balance_never_negative$/m);

    writeFileSync(join(dir, 'laws', 'wallet.test.ts'), law.replace(faulty, fixed));
    const good = sh(dir, COMMANDS[4] ?? '', 0);
    assert.match(good, /^PASSED balance_never_negative, seed [0-9]+, 500 runs$/m);
    rmSync(dir, { recursive: true, force: true });
  });

  test(`RP-12: the text and JSON examples of report.md are what the command gives for the wallet, under ${runner}`, async () => {
    const p = copyFixture('conformance/wallet', runner);
    rmSync(join(p.dir, 'laws', 'wallet.test.mjs'));
    if (runner === 'vitest') {
      // As after step 2 of the install guide: package.json lists vitest, so the command chooses it.
      const pkg = JSON.parse(readFileSync(join(p.dir, 'package.json'), 'utf8')) as Record<string, unknown>;
      writeFileSync(join(p.dir, 'package.json'), JSON.stringify({ ...pkg, devDependencies: { vitest: '>=5.0.0' } }));
    }
    const r = await runCommand(p, ['--json=report.json'], { env: { LEXLEGIS_SEED: '48213' } });
    expectExit(r, 1);
    const [text] = blocks('doc/guide/report.md', 'text').filter((b) => b.startsWith('FAILED'));
    assert.equal(r.stdout, text);
    assert.deepEqual(blocks('doc/guide/report.md', 'json'), [readFileSync(join(p.dir, 'report.json'), 'utf8')]);
  });
}

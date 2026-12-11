import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';

// RP-11: each conformance case of the specification has an owner test file under each runner, and CI runs them.
// CI cannot read the specification repository, so the list of cases is copied here (plan 09, assumption 2).

const root = join(import.meta.dirname, '..', '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

/** Each case name of the specification, and the test file of its owner without `.<runner>.test.ts`. */
const CASES: Record<string, string> = {
  Wallet: 'test/conformance/wallet',
  'Rejected action': 'test/ex-vacuous-actions',
  'No verification': 'test/ex-vacuous-checks',
  'Late verification': 'test/ex-vacuous-checks',
  'Unexpected error': 'test/ex-errors',
  'Check after rejection': 'test/ex-rejections',
  Condition: 'test/la-condition',
  'Changed declaration': 'test/la-identity',
  Hooks: 'test/hk-hooks',
  'Failed hook': 'test/hk-failure',
  'Invalid seed': 'test/rs-bad-seed',
  'No laws': 'test/cli/rp-did-not-run',
  'Partial run': 'test/cli/rp-did-not-run',
  'Other file': 'test/cli/rp-json-path',
  'Selected law': 'test/cli/rp-select',
};

/**
 * The titles of the tests that an owner file registers for `runner`. An owner file calls functions of a
 * `*.cases.ts` module with the runner name. The titles are the `test(...)` titles in the bodies of those functions.
 */
function titles(file: string, runner: string): string[] {
  const text = read(file);
  const imports = [...text.matchAll(/import \{([^}]+)\} from '(\.[^']+\.cases\.ts)'/g)];
  assert.ok(imports.length > 0, `${file} imports no cases module`);
  const found: string[] = [];
  for (const [, names = '', from = ''] of imports) {
    const module = read(join(dirname(file), from));
    for (const name of names.split(',').map((n) => n.trim())) {
      if (!new RegExp(`^${name}\\('${runner}'\\);$`, 'm').test(text)) continue;
      const start = module.indexOf(`export function ${name}(`);
      assert.ok(start >= 0, `${from} has no function ${name}`);
      const end = module.indexOf('\nexport ', start + 1);
      const body = module.slice(start, end < 0 ? undefined : end);
      for (const [, title = ''] of body.matchAll(/test\(\s*[`'](.*?)[`']\s*,/g)) found.push(title);
    }
  }
  return found;
}

test('RP-11: each of the 15 conformance cases has an owner test file with the case name under each runner', () => {
  assert.equal(Object.keys(CASES).length, 15);
  for (const [name, owner] of Object.entries(CASES)) {
    for (const runner of ['node', 'vitest']) {
      const file = `${owner}.${runner}.test.ts`;
      assert.ok(existsSync(join(root, file)), `${name}: ${file} is missing`);
      const t = titles(file, runner);
      assert.ok(
        t.some((title) => title.includes(name)),
        `${name}: no test of ${file} has the case name in its title:\n${t.join('\n')}`,
      );
    }
  }
});

test('RP-11: npm test runs every owner file, and CI runs npm test on Node.js 22, 24 and 26 as a user that is not root', () => {
  const script = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts.test ?? '';
  for (const glob of ['"test/*.test.ts"', '"test/cli/*.test.ts"', '"test/conformance/*.test.ts"']) assert.ok(script.includes(glob), script);
  const ci = read('.github/workflows/ci.yml');
  assert.ok(ci.includes('node: ["22", "24", "26"]'), 'the Node.js versions of CI');
  assert.match(ci, /run: scripts\/node\.sh \$\{\{ matrix\.node \}\} npm test$/m);
  // scripts/node.sh refuses root and runs the container as the user of the CI runner.
  assert.ok(read('scripts/node.sh').includes('--user "$(id -u):$(id -g)"'));
  assert.ok(!ci.includes('test:vitest'), 'the Vitest cases run inside npm test');
});

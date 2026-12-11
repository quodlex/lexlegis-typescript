// Text checks of the law protection guide and its example files (plan 08). The command runs of the example workflows
// are in test/protection.node.test.ts and test/protection.vitest.test.ts.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ABSENT, fixtureFiles, matches, OWNER, owners, read, workflow } from './protection.cases.ts';

const guide = read('doc/guide/law-protection.md');
const example = read('doc/guide/protection/CODEOWNERS');
const has = (text: string, part: string, what = 'the guide') => assert.ok(text.includes(part), `${what} lacks ${JSON.stringify(part)}`);
const section = (title: string) => {
  const start = guide.indexOf(`\n## ${title}\n`);
  assert.ok(start >= 0, `no section ${title}`);
  const end = guide.indexOf('\n## ', start + 1);
  return guide.slice(start, end < 0 ? undefined : end);
};
const FIXED = ['/laws/', '/package.json', '/package-lock.json', '/npm-shrinkwrap.json', '/.npmrc', '/vitest.config.*', '/vite.config.*', '/.github/'];

test('LP-1 matching rules: each pattern form, and an unknown form fails', () => {
  const rows: [string, string, boolean][] = [
    ['*', 'any/file.ts', true],
    ['/laws/', 'laws/a.test.ts', true],
    ['/laws/', 'laws/support/deep/x.ts', true],
    ['/laws/', 'src/laws/a.ts', false],
    ['/package.json', 'package.json', true],
    ['/package.json', 'sub/package.json', false],
    ['/vitest.config.*', 'vitest.config.ts', true],
    ['/vitest.config.*', 'vitest.config.d/x.ts', false],
  ];
  for (const [pattern, path, want] of rows) assert.equal(matches(pattern, path), want, `${pattern} ${path}`);
  for (const bad of ['laws/', '*.ts', '/a/**', '/a*/b', '/a?.ts', '/[ab].ts', '!/x']) assert.throws(() => matches(bad, 'x'), /unknown pattern form/, bad);
  assert.deepEqual(owners('* @a\n/x @b\n', 'x'), ['@b']);
  assert.deepEqual(owners('/x @b\n* @a\n', 'x'), ['@a']);
});

test('LP-1 protected files: the guide lists each path with its reason, and each fixture path has the example owner', () => {
  const table = section('Files to protect');
  for (const row of [
    '| `/laws/` | The laws and their support code |',
    '| `/package.json` | The version of lexlegis, of Vitest and of each dependency.',
    '| `/package-lock.json`, `/npm-shrinkwrap.json` | The exact code of lexlegis',
    'Protect it also while it does not exist |',
    '| `/.npmrc` | The registry, and options that npm gives to Node.js. Protect it also while it does not exist |',
    '| `/vitest.config.*`, `/vite.config.*` | The Vitest configuration.',
    'Protect both names also under node:test, because a later change of runner uses them |',
    '| `/.github/` | The law job, other workflows that can report a check with the same name, and the code owners file |',
    '| Each script, setup file or configuration file that the law job, the Vitest configuration or a law uses | It changes what runs |',
    'for example a Vitest setup file or `tsconfig.json`',
    'Protect the lockfile of the package manager that you use',
    'such as a monorepo, change the paths',
  ]) {
    has(table, row);
  }
  const files = fixtureFiles();
  assert.ok(files.includes('laws/support/wallet-fake.ts'), files.join('\n'));
  assert.ok(files.includes('vitest.config.ts'), files.join('\n'));
  for (const path of [...files, ...ABSENT]) assert.deepEqual(owners(example, path), [OWNER], path);
});

test('LP-2 code owners example: one line for each fixed path, the placeholder, comments, and it wins over an earlier * line', () => {
  const lines = example.split('\n').filter((l) => l.trim() !== '' && !l.startsWith('#'));
  assert.deepEqual(
    lines.map((l) => l.split(/\s+/)[0]),
    FIXED,
  );
  for (const l of lines) assert.deepEqual(l.split(/\s+/).slice(1), [OWNER], l);
  assert.deepEqual(owners(example, '.github/CODEOWNERS'), [OWNER]);
  has(example, 'Add these lines at the end of .github/CODEOWNERS', 'CODEOWNERS');
  has(example, `Replace ${OWNER} with`, 'CODEOWNERS');
  const after = `* @someone-else\n/docs/ @docs-team\n${example}`;
  for (const path of [...fixtureFiles(), ...ABSENT]) assert.deepEqual(owners(after, path), [OWNER], path);
});

test('LP-2 guide: the six needs, without GitHub terms, the host settings, and no git hook', () => {
  const needs = section('What the host must do');
  for (const part of [
    '1. Each protected file has an owner, and a change to it needs the approval of an owner.',
    '2. A branch that receives merges accepts changes only through a reviewed change request',
    'The host accepts the law job result only from the CI system that runs it',
    '3. New commits remove earlier approvals. The approval must be for the most recent push.',
    '4. The rules apply to administrators too, and nobody can bypass them.',
    '5. A coding agent has its own identity. It is not an approver, has no administrator rights and does not use the token of a person.',
    '6. The approver is not the author. A person who pushed a commit to a change is also its author.',
    'A project with one person cannot meet this',
    'A host that cannot enforce them does not meet the specification',
    'A local git hook, such as one from `husky`, does not meet the requirement',
  ]) {
    has(needs, part);
  }
  const settings = section('Set it up on GitHub');
  for (const part of [
    'to the **end** of `.github/CODEOWNERS`',
    'move it to `.github/`',
    'They need write access',
    'Require a pull request, require review from code owners, and require the status check `laws` to pass. Keep force pushes off.',
    'select GitHub Actions as the expected source of `laws` (not verified)',
    'Dismiss earlier approvals when new commits arrive, and require approval of the most recent push.',
    'Apply the rules to administrators, and allow no bypass.',
    'an identity that is not a code owner, has no administrator rights and does not use the token of a person',
    'must not approve a change that holds their own commit',
  ]) {
    has(settings, part);
  }
  // Until the host trial shows a blocked merge, the guide does not claim that the specification is met.
  has(guide, 'this setup is not shown to meet the specification');
});

test('LP-3 law job: each workflow has the required properties and none of the forbidden ones', () => {
  for (const runner of ['node', 'vitest'] as const) {
    const w = workflow(runner);
    const code = w
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n');
    const has3 = (part: string | RegExp) =>
      typeof part === 'string' ? has(code, part, `laws-${runner}.yml`) : assert.match(code, part, `laws-${runner}.yml`);
    has3('on:\n  pull_request:\n    branches: [main]\n');
    has3('permissions:\n  contents: read\n');
    has3('jobs:\n  laws:\n');
    assert.equal(code.slice(code.indexOf('jobs:')).match(/^ {2}[a-z]/gm)?.length, 1, 'one job');
    has3('persist-credentials: false');
    has3('run: npm ci');
    has3(`run: npx --no -- lexlegis --runner=${runner} --json=\${{ runner.temp }}/lexlegis.json`);
    has3('if-no-files-found: ignore');
    has3('retention-days: 7');
    const node = /node-version: "([0-9]+)(?:\.([0-9]+))?/.exec(code);
    assert.ok(node && (Number(node[1]) > 22 || (Number(node[1]) === 22 && Number(node[2] ?? 0) >= 18)), 'Node.js 22.18 or later');
    const uses = [...code.matchAll(/uses: (\S+)@(\S+)(.*)/g)];
    assert.deepEqual(
      uses.map((u) => u[1]),
      ['actions/checkout', 'actions/setup-node', 'actions/upload-artifact'],
    );
    for (const u of uses) {
      assert.match(u[2] ?? '', /^[0-9a-f]{40}$/, u[0]);
      assert.match(u[3] ?? '', /^ # v[0-9]+\.[0-9]+\.[0-9]+$/, u[0]);
    }
    // The only condition is on the upload step, after the command.
    const ifs = [...code.matchAll(/^\s*(?:- )?if:(.*)$/gm)];
    assert.deepEqual(
      ifs.map((m) => m[1]?.trim()),
      ['${{ !cancelled() }}'],
    );
    assert.ok(code.indexOf('if: ${{ !cancelled() }}') > code.indexOf('npx --no -- lexlegis'));
    assert.ok(code.indexOf('if: ${{ !cancelled() }}') > code.indexOf('actions/upload-artifact'));
    for (const bad of ['paths:', 'paths-ignore:', 'strategy:', 'matrix', 'secrets.', 'continue-on-error', '|| true', '--law', 'LEXLEGIS_SEED', 'LEXLEGIS_REPORT_DIR', 'LEXLEGIS_LAW', 'NODE_OPTIONS', 'pull_request_target']) {
      assert.ok(!code.includes(bad), `laws-${runner}.yml holds ${bad}`);
    }
  }
  // The two workflows differ only in the runner value and the comments.
  const strip = (w: string) =>
    w
      .split('\n')
      .filter((l) => !l.trim().startsWith('#'))
      .join('\n')
      .replace('--runner=vitest', '--runner=node');
  assert.equal(strip(workflow('vitest')), strip(workflow('node')));
});

test('LP-3 law job: the guide statements', () => {
  for (const part of [
    'Make `laws` the required check',
    'to `.github/workflows/laws.yml`',
    'Install `@quodlex/lexlegis` as a development dependency. For laws that run under Vitest, also install `vitest`',
    'Keep the command in the workflow file, not in a `package.json` script',
    'Add the services that the laws need, such as a disposable database',
    'CI uses the command, not plain `node --test` or `vitest run`',
    'The plain runners do not detect duplicate law names, give other exit codes and write no JSON report',
    'Exit code 1 can also mean that npx could not find or start the command. The job still fails',
    'The uploaded report can hold secrets or personal data. A person with read access to the repository can download it (not verified). Use test data only',
    'A project with a merge queue must also run the job for the queue (not verified)',
    '`npx --no -- lexlegis --runner=<runner> --json=${{ runner.temp }}/lexlegis.json`',
    'without it, npm reads `--runner` and `--json` as its own options',
  ]) {
    has(guide, part);
  }
});

test('RP-12: the guide links the report guide in the law job section', () => {
  has(section('The law job'), '[`report.md`](report.md) explains the exit codes');
});

test('LP-5 limits: the Limits section states each point', () => {
  const limits = section('Limits');
  for (const part of [
    'An approval only shows that a person accepted the change. It does not show that the law is still strong',
    'Code outside the protected files can change what a law tests',
    'A base class outside `laws/` can also lower `runs` or `maxActions`, or replace a hook',
    'The code under test runs in the same process as the law',
    'A removed law file is invisible to the command while another law remains',
    '`.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs`',
    'a law class with no `lawTest` call in a file that has another law',
    'A law file with no `lawTest` call at all gives exit code 2',
    'A Vitest configuration can replace a module with an alias or run a setup file before each law',
    'A law file that it excludes gives exit code 2',
    'A person who controls the host settings can remove the protection',
    'The host can possibly accept an approval from a person who pushed an earlier commit (not verified)',
    'The host can possibly count a skipped job as passed (not verified)',
    'The protection does not exist until the host settings are on. The code owners file alone blocks nothing',
    'each dependency change needs an approver. This includes a pull request from a dependency bot',
    'A person who updates a hash must check the new version',
  ]) {
    has(limits, part);
  }
});

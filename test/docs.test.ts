import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { blocks, guideLaw, read } from './docs.cases.ts';

// RP-12: text checks of the README and the guides (plan 09, unit 09.2). docs.node.test.ts and docs.vitest.test.ts
// run the install guide and the report examples.

const flat = (file: string) => read(file).split(/\s+/).join(' ');
function states(file: string, ...parts: string[]): void {
  const text = flat(file);
  for (const part of parts) assert.ok(text.includes(part), `${file} lacks ${JSON.stringify(part)}`);
}
const guides = readdirSync(join(import.meta.dirname, '..', 'doc', 'guide')).filter((f) => f.endsWith('.md'));

test('RP-12: README.md says what lexlegis is, that a pass is not proof, and shows installation, the command, CI and the secrets warning', () => {
  states(
    'README.md',
    'searches for a sequence of calls that breaks a rule of your application',
    '**A pass is not proof.** It means only that the search found no failure.',
    'npm install --save-dev @quodlex/lexlegis',
    'npm install --save-dev @quodlex/lexlegis vitest',
    'npx --no -- lexlegis',
    '**CI (continuous integration) must use the command.**',
    '**A report can hold secrets or personal data.**',
    '(doc/guide/install.md)',
    '(doc/guide/report.md)',
  );
  for (const g of guides) states('README.md', `(doc/guide/${g})`);
});

test('RP-12: the wallet examples of README.md are the law of the install guide, for each runner, and its report is the report guide example', () => {
  assert.deepEqual(blocks('README.md', 'ts'), [guideLaw('node').law, guideLaw('vitest').law]);
  const report = blocks('doc/guide/report.md', 'text').filter((b) => b.startsWith('FAILED'));
  assert.deepEqual(blocks('README.md', 'text'), report);
});

test('RP-12: every example starts the command as npx --no -- lexlegis', () => {
  const files = ['README.md', 'CONTRIBUTING.md', ...guides.map((g) => `doc/guide/${g}`), 'doc/guide/protection/laws-node.yml', 'doc/guide/protection/laws-vitest.yml'];
  let seen = 0;
  for (const file of files) {
    let text = read(file);
    const code: string[] = [];
    if (file.endsWith('.yml')) code.push(text);
    else {
      text = text.replace(/```[a-z]*\n([\s\S]*?)\n```/g, (_m, body: string) => (code.push(body), ''));
      for (const [, span = ''] of text.matchAll(/`([^`\n]+)`/g)) code.push(span);
    }
    for (const line of code.flatMap((c) => c.split('\n'))) {
      if (!/\b(npx|npm exec)\b.*\blexlegis\b/.test(line)) continue;
      seen++;
      assert.match(line, /\b(npx|npm exec) --no -- lexlegis\b/, `${file}: ${line}`);
      assert.doesNotMatch(line, /\b(npx|npm exec)(?! --no -- lexlegis)\b.*\blexlegis\b/, `${file}: ${line}`);
    }
  }
  assert.ok(seen > 10, `only ${seen} examples`);
});

test('RP-12: the documentation index has a row for each guide page and for this PRD', () => {
  const index = read('doc/documentation_index.md');
  assert.deepEqual(guides.slice().sort(), ['database.md', 'execution.md', 'install.md', 'law-protection.md', 'laws.md', 'replay.md', 'report.md', 'reset.md']);
  for (const g of guides) assert.ok(index.includes(`| [\`guide/${g}\`](guide/${g}) |`), `no index row for ${g}`);
  assert.ok(index.includes('(specs/spec-reporting.md)'));
});

test('RP-12: the report guide states each point of RP-12 and each language limit with its exit code', () => {
  states(
    'doc/guide/report.md',
    '**A report can hold secrets or personal data.**',
    'Do not publish a report as a public CI artifact.',
    '## The text report', '## The JSON file', '## Exit codes', '### Runner choice', '## Input values and escaping', '## Plain runners',
    '`--json=<file>`', '`--law=<name>`', '`--runner=node` or `--runner=vitest`', '`--timeout=<seconds>`',
    '| 0 |', '| 1 |', '| 2 |', 'Code 2 wins over code 1.',
    'larger than 2^53', 'A plain `JSON.parse` in JavaScript turns such a number into a floating point number and loses digits.',
    'These stay raw: a runner error that the command relays on standard error',
    'They do not detect two laws with one name.',
    'A failed `expect.soft` fails the test, and the command exits with 2',
    '`retry` does not apply to a law', '`bail` stops later laws', 'A setup file that throws gives 2.',
    'A run of laws that takes longer than 10 minutes needs a higher `--timeout`.',
    'Set a time limit on the CI job when a plain runner runs your laws.',
    'Version 0.1 supports Linux and macOS. Windows is not supported',
    '**CI must use the command.**',
    '(../adr/0003-verification.md)', '(../adr/0004-command-runners-discovery.md)', '(../adr/0005-time-limit.md)',
  );
  // The nine rows of the language limits of the PRD, each with an exit code cell.
  const rows = read('doc/guide/report.md').split('\n').filter((l) => /^\| [1-9]\. /.test(l));
  assert.equal(rows.length, 9);
  for (const row of rows) assert.equal(row.split(' | ').length, 3, row);
  for (const [n, exit] of [[1, '2, and the cause names the law'], [2, 'The code of the runner'], [3, '0 if the other laws pass'], [4, '1. No lexlegis code runs'], [5, '2 if the law passed. 1 if the law failed'], [6, '2 under the command'], [7, '0 if the other laws pass'], [8, '0 is possible'], [9, 'None']] as const) {
    assert.ok(rows[n - 1]?.includes(exit), `row ${n}: ${rows[n - 1]}`);
  }
});

test('RP-7, RP-12: the reader of the report guide keeps the exact digits of a seed above 2^53', () => {
  const [code = ''] = blocks('doc/guide/report.md', 'js');
  const parse = new Function('text', `${code}return report;`) as (text: string) => { laws: { seed: unknown; runs: unknown }[] };
  const report = parse('{"spec":"0.1","laws":[{"name":"a","status":"passed","seed":9223372036854775807,"runs":500}]}');
  assert.equal(report.laws[0]?.seed, 9223372036854775807n);
  assert.equal(report.laws[0]?.runs, 500);
});

test('ADR 0001: the packed package holds only dist/, README.md, LICENSE, CHANGELOG.md and package.json, and no TypeScript source', () => {
  const r = spawnSync('npm', ['pack', '--dry-run', '--json'], { cwd: join(import.meta.dirname, '..'), encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const [info] = JSON.parse(r.stdout) as { files: { path: string }[] }[];
  const files = (info?.files ?? []).map((f) => f.path);
  assert.ok(files.includes('dist/index.js'), files.join('\n'));
  assert.ok(files.includes('dist/cli/main.js'), files.join('\n'));
  assert.ok(files.includes('dist/pg.d.ts'), files.join('\n'));
  for (const f of files) {
    assert.ok(f.startsWith('dist/') || ['README.md', 'LICENSE', 'CHANGELOG.md', 'package.json'].includes(f), f);
    assert.ok(!f.endsWith('.ts') || f.endsWith('.d.ts'), f);
  }
  const pkg = JSON.parse(read('package.json')) as Record<string, unknown>;
  assert.deepEqual(pkg.files, ['dist', 'CHANGELOG.md']);
  assert.ok(files.includes('CHANGELOG.md'), 'CHANGELOG.md ships');
  assert.deepEqual(Object.keys(pkg.exports as object), ['.', './node', './vitest', './pg']);
  assert.deepEqual(pkg.bin, { lexlegis: 'dist/cli/main.js' });
  assert.deepEqual(pkg.engines, { node: '>=22.18' });
  assert.equal(pkg.author, 'Mystery Digital Limited');
  assert.equal(pkg.license, 'MIT');
});

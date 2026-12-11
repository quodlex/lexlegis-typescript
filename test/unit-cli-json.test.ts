import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { clearJsonPath, jsonReport, writeJson } from '../src/cli/json.ts';
import type { LawRecord } from '../src/record.ts';

const MAX = '9223372036854775807';

test('jsonReport: the shape of the specification, with the exact digits of the seed and of inputs', () => {
  const laws: LawRecord[] = [
    { law: 'a', file: 'f', state: 'passed', seed: MAX, runs: 3 },
    { law: 'b', file: 'f', state: 'failed', seed: '1', runs: 2, reason: 'check', message: 'm', steps: [
      { action: 'go', input: { big: MAX, list: `[${MAX},1.50]`, s: '"x\\ud800"' }, rejected: true },
      { action: 'none', input: {}, rejected: false },
    ] },
  ];
  const text = jsonReport(laws);
  assert.ok(text.includes(`"seed": ${MAX},`), text);
  assert.ok(text.includes(`"big": ${MAX},`), text);
  assert.ok(text.includes('1.50'), text);
  assert.ok(text.includes('"s": "x\\ud800"'), text);
  const json = JSON.parse(text);
  assert.deepEqual(Object.keys(json), ['spec', 'laws']);
  assert.deepEqual(json.laws.map((l: object) => Object.keys(l)), [
    ['name', 'status', 'seed', 'runs'],
    ['name', 'status', 'reason', 'message', 'seed', 'runs', 'steps'],
  ]);
  assert.deepEqual(json.laws[1].steps[1], { action: 'none', input: {}, rejected: false });
});

test('clearJsonPath and writeJson: an old report goes, other files stay, and the new file has mode 0600', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lexlegis-json-'));
  const path = join(dir, 'r.json');
  assert.equal(clearJsonPath(path), undefined);
  writeFileSync(path, '{"spec":"0.1","laws":[]}');
  assert.equal(clearJsonPath(path), undefined);
  assert.throws(() => statSync(path));
  writeFileSync(path, '{"spec":"0.1"}');
  assert.match(clearJsonPath(path) ?? '', /not a lexlegis report/);
  assert.equal(readFileSync(path, 'utf8'), '{"spec":"0.1"}');
  assert.match(clearJsonPath(join(dir, 'no', 'r.json')) ?? '', /missing or not writable/);
  assert.equal(writeJson(join(dir, 'w.json'), 'text'), undefined);
  assert.equal(statSync(join(dir, 'w.json')).mode & 0o777, 0o600);
  assert.match(writeJson(join(dir, 'no', 'w.json'), 'text') ?? '', /cannot write/);
});

test('jsonReport: spec 0.1, and a record without a seed or steps', () => {
  const json = JSON.parse(jsonReport([{ law: 'b', file: 'f', state: 'failed', runs: 1, reason: 'check', message: 'm' }]));
  assert.equal(json.spec, '0.1');
  assert.deepEqual([json.laws[0].seed, json.laws[0].steps], [0, []]);
});

test('clearJsonPath: a folder at the path, a file as the directory, and a path that cannot be checked', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lexlegis-json-'));
  mkdirSync(join(dir, 'folder'));
  assert.equal(clearJsonPath(join(dir, 'folder')), `--json=${join(dir, 'folder')} holds something that is not a lexlegis report, so the command keeps it and runs no law`);
  writeFileSync(join(dir, 'file'), '');
  assert.equal(clearJsonPath(join(dir, 'file', 'r.json')), `the directory of --json=${join(dir, 'file', 'r.json')} is not a directory`);
  const long = join(dir, `${'x'.repeat(300)}.json`);
  assert.match(clearJsonPath(long) ?? '', /^cannot check --json=.*ENAMETOOLONG/);
  writeFileSync(join(dir, 'bad.json'), '{');
  assert.match(clearJsonPath(join(dir, 'bad.json')) ?? '', /not a lexlegis report/);
  writeFileSync(join(dir, 'list.json'), '[]');
  assert.match(clearJsonPath(join(dir, 'list.json')) ?? '', /not a lexlegis report/);
  mkdirSync(join(dir, 'locked'));
  chmodSync(join(dir, 'locked'), 0o500);
  assert.match(clearJsonPath(join(dir, 'locked', 'r.json')) ?? '', /missing or not writable: EACCES/);
});

test('writeJson: a file that appeared at the path stays, and no temporary file remains (RP-8, ADR 0004 amendment 8)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lexlegis-json-'));
  const path = join(dir, 'r.json');
  writeFileSync(path, 'mine');
  assert.equal(writeJson(path, 'report'), `--json=${path} appeared while the laws ran, so the command keeps it and writes no report`);
  assert.equal(readFileSync(path, 'utf8'), 'mine');
  assert.deepEqual(readdirSync(dir), ['r.json']);
  // A written report leaves no temporary file either.
  assert.equal(writeJson(join(dir, 'w.json'), 'report'), undefined);
  assert.deepEqual(readdirSync(dir).sort(), ['r.json', 'w.json']);
  assert.equal(readFileSync(join(dir, 'w.json'), 'utf8'), 'report');
});

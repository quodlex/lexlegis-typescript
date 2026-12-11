import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide, parseRecord, type DecideInput, type Reported } from '../src/cli/decide.ts';
import type { LawRecord } from '../src/record.ts';

// Hand-written reported tests and records for the exit code decision of RP-3, RP-4 and RP-9.

const A = '/p/laws/a.test.ts';
const B = '/p/laws/b.test.ts';
const pass = (law: string, file = A): LawRecord => ({ law, file, state: 'passed', seed: '1', runs: 3 });
const fail = (law: string, file = A): LawRecord => ({ law, file, state: 'failed', seed: '1', runs: 2, reason: 'check', message: 'm', steps: [] });
const reported = (name: string, state: Reported['state'] = 'passed', file = A): Reported => ({ file, name, state });

function input(records: LawRecord[], tests: Reported[], more: Partial<DecideInput> = {}): DecideInput {
  return {
    cwd: '/p',
    lawFiles: [...new Set([...records.map((r) => r.file), ...tests.map((t) => t.file)])],
    run: { tests, failedFiles: [], errors: [] },
    records: records.map((record, i) => ({ path: `${i}.json`, record })),
    ...more,
  };
}
const causes = (d: ReturnType<typeof decide>) => d.causes.map((c) => c.text);

test('decide: 0 only when each selected record passed, 1 when one failed', () => {
  assert.equal(decide(input([pass('a')], [reported('a')])).code, 0);
  assert.equal(decide(input([pass('a'), fail('b')], [reported('a'), reported('b', 'failed')])).code, 1);
  // No record at all is not a pass.
  assert.equal(decide(input([], [], { lawFiles: [A] })).code, 2);
});

test('decide: the laws are in name order by UTF-16 code units, without filtered records', () => {
  const recs = [pass('b'), pass('a_z'), pass('B'), { law: 'f', file: A, state: 'filtered' } as LawRecord];
  const d = decide(input(recs, recs.map((r) => reported(r.law))));
  assert.deepEqual(d.laws.map((r) => r.law), ['B', 'a_z', 'b']);
});

test('decide: each case of exit code 2', () => {
  const cases: [string, DecideInput, string][] = [
    ['started', input([{ law: 'a', file: A, state: 'started', seed: '5' }], []), 'law a did not finish, seed 5'],
    ['did not run', input([{ law: 'a', file: A, state: 'did not run', cause: 'why' }], [reported('a', 'failed')]), 'law a did not run: why'],
    ['duplicate', input([pass('a'), pass('a', B)], [reported('a'), reported('a', 'passed', B)]), 'law a has 2 lawTest calls, a law name must be unique: laws/a.test.ts, laws/b.test.ts'],
    ['not reported', input([pass('a')], [], { lawFiles: [A] }), 'the record of law a names test a in laws/a.test.ts, which the runner did not report'],
    ['skipped', input([pass('a')], [reported('a'), reported('s', 'skipped')]), 'test s in laws/a.test.ts was skipped'],
    ['no record', input([pass('a')], [reported('a'), reported('x')]), 'test x in laws/a.test.ts passed and has no record'],
    ['unexplained', input([pass('a')], [reported('a', 'failed')]), 'test a in laws/a.test.ts failed, and no failed law record explains it'],
    ['silent file', input([pass('a')], [reported('a')], { lawFiles: [A, B] }), 'the law file laws/b.test.ts has no record and no test'],
    ['unknown law', input([pass('a'), { law: 'b', file: B, state: 'filtered' }], [reported('a'), reported('b', 'passed', B)], { law: 'nope' }), '--law=nope matches no law. Known laws: a, b'],
  ];
  for (const [name, i, cause] of cases) {
    const d = decide(i);
    assert.equal(d.code, 2, name);
    assert.ok(causes(d).some((c) => c.startsWith(cause)), `${name}: ${causes(d).join(' | ')}`);
  }
  const files = decide(input([pass('a')], [reported('a')], { run: { tests: [reported('a')], failedFiles: [{ file: B, error: 'boom' }], errors: ['late'] } }));
  assert.deepEqual(files.causes.slice(-2), [
    { text: 'the law file laws/b.test.ts failed to load, or the runner reported an error outside a test', raw: 'boom' },
    { text: 'the runner reported an error outside a test', raw: 'late' },
  ]);
  const unreadable = decide({ ...input([pass('a')], [reported('a')]), records: [{ path: 'x.json', error: 'bad' }, { path: 'a.json', record: pass('a') }] });
  assert.deepEqual([unreadable.code, causes(unreadable)], [2, ['the record x.json cannot be read: bad']]);
});

test('decide: code 2 wins over 1, and a duplicate name is never listed as passed', () => {
  const d = decide(input([fail('a'), { law: 'b', file: B, state: 'did not run', cause: 'c' }], [reported('a', 'failed'), reported('b', 'failed', B)]));
  assert.equal(d.code, 2);
  assert.deepEqual(d.laws.map((r) => r.state), ['failed', 'did not run']);
  const dup = decide(input([pass('a'), pass('a', B), pass('c')], [reported('a'), reported('a', 'passed', B), reported('c')]));
  assert.deepEqual(dup.laws.map((r) => r.law), ['c']);
});

test('decide: a line break in a test name or a file path is escaped (RP-6)', () => {
  const d = decide(input([pass('a')], [reported('a'), reported('x\ny', 'passed', '/p/laws/c\nd.test.ts')]));
  assert.deepEqual(causes(d), ['test x\\x0ay in laws/c\\x0ad.test.ts passed and has no record. It is not a law, and laws/ must hold no other test']);
});

test('decide: --law selects one law, and a filtered law passes without a run', () => {
  const recs: LawRecord[] = [pass('a'), { law: 'b', file: B, state: 'filtered' }];
  const d = decide(input(recs, [reported('a'), reported('b', 'passed', B)], { law: 'a' }));
  assert.deepEqual([d.code, d.laws.map((r) => r.law)], [0, ['a']]);
});

test('parseRecord: a record of the right form, and each wrong form', () => {
  const good = { law: 'a', file: A, state: 'failed', seed: '9223372036854775807', runs: 2, reason: 'check', message: 'm', steps: [{ action: 'go', input: { n: '1' }, rejected: false }] };
  assert.deepEqual(parseRecord(JSON.stringify(good)), good);
  const bad = [
    'not json',
    '[]',
    '{"law":"a","file":"f","state":"odd"}',
    JSON.stringify({ ...good, seed: '-1' }),
    JSON.stringify({ ...good, seed: 1 }),
    JSON.stringify({ ...good, runs: 1.5 }),
    JSON.stringify({ ...good, reason: 'other' }),
    JSON.stringify({ ...good, steps: [{ action: 'go', input: { n: '{' }, rejected: false }] }),
    JSON.stringify({ ...good, message: undefined }),
    JSON.stringify({ law: 'a', file: A, state: 'passed' }),
    JSON.stringify({ law: 'a', file: A, state: 'did not run' }),
  ];
  for (const text of bad) assert.throws(() => parseRecord(text), Error, text);
});

test('decide: after a stop, the causes that the stop explains are left out', () => {
  const started: LawRecord = { law: 'a', file: A, state: 'started', seed: '1' };
  const i = input([started], [reported('a', 'skipped'), reported('b', 'skipped', B)], { lawFiles: [A, B, '/p/laws/c.test.ts'], stopped: true });
  const d = decide(i);
  assert.equal(d.code, 2);
  assert.deepEqual(causes(d), ['law a did not finish, seed 1: the test process ended or the runner stopped the test before the law finished']);
  assert.equal(decide({ ...i, stopped: false }).causes.length, 4);
});

test('decide: after a stop, --law does not say that it matches no law, because the law may not have started', () => {
  const d = decide(input([pass('a')], [reported('a')], { law: 'b', lawFiles: [A, B], stopped: true }));
  assert.deepEqual(causes(d), []);
});

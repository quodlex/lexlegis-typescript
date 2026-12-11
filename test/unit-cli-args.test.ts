import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseOptions, UsageError } from '../src/cli/args.ts';
import { testFilter } from '../src/cli/discover.ts';

test('parseOptions: the four options in the form --option=value, and the default time limit of 600 seconds', () => {
  assert.deepEqual(parseOptions([]), { timeout: 600 });
  assert.deepEqual(parseOptions(['--json=r.json', '--law=a', '--runner=vitest', '--timeout=0']), {
    json: 'r.json',
    law: 'a',
    runner: 'vitest',
    timeout: 0,
  });
  assert.equal(parseOptions(['--timeout=007']).timeout, 7);
});

test('parseOptions: each usage error of RP-10', () => {
  const wrong = [
    ['--help'],
    ['-h'],
    ['--color'],
    ['--law=a', '--law=a'],
    ['--law='],
    ['--json'],
    ['--law', 'a'],
    ['--runner=jest'],
    ['--timeout=-1'],
    ['--timeout=1.5'],
    ['--timeout=abc'],
    ['--timeout='],
    ['--timeout=1e3'],
    ['file.ts'],
    ['--'],
  ];
  for (const args of wrong) assert.throws(() => parseOptions(args), UsageError, args.join(' '));
});

test('testFilter: the test filters of NODE_OPTIONS, also with _ in the name', () => {
  assert.equal(testFilter(undefined), undefined);
  assert.equal(testFilter('--max-old-space-size=100 --test-reporter=spec'), undefined);
  assert.equal(testFilter('--test-name-pattern=a'), '--test-name-pattern');
  assert.equal(testFilter('--x --test-skip-pattern "b"'), '--test-skip-pattern');
  assert.equal(testFilter('--test-only'), '--test-only');
  assert.equal(testFilter('--test_shard=1/2'), '--test-shard');
  assert.equal(testFilter('--test-only-not'), undefined);
  // Node.js accepts a quoted option in NODE_OPTIONS.
  assert.equal(testFilter('--x "--test-only"'), '--test-only');
  assert.equal(testFilter('"--test-name-pattern=a b"'), '--test-name-pattern');
});

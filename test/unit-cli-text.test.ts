import assert from 'node:assert/strict';
import { test } from 'node:test';
import { textReport } from '../src/cli/text.ts';
import type { LawRecord } from '../src/record.ts';

const failed: LawRecord = {
  law: 'balance_never_negative',
  file: 'f',
  state: 'failed',
  seed: '48213',
  runs: 18,
  reason: 'check',
  message: 'balance is -1',
  steps: [{ action: 'withdraw', input: { amount: '101' }, rejected: false }],
};

test('textReport: the examples of RP-5', () => {
  assert.equal(
    textReport([{ ...failed, runs: 17 }], 1),
    'FAILED balance_never_negative (check), seed 48213, 17 runs\n  balance is -1\n  1. withdraw(amount: 101)\n' +
      '  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative\n\n1 law: 0 passed, 1 failed. Exit 1.\n',
  );
  const kept: LawRecord = { ...failed, state: 'did not run', cause: 'lexlegis: hook failure: law balance_never_negative, afterRun, run 18: Error: connection lost' };
  assert.equal(
    textReport([{ law: 'a_passes', file: 'f', state: 'passed', seed: '7', runs: 500 }, kept], 2),
    'PASSED a_passes, seed 7, 500 runs\n\n' +
      'DID NOT RUN balance_never_negative, seed 48213\n' +
      '  lexlegis: hook failure: law balance_never_negative, afterRun, run 18: Error: connection lost\n' +
      '  failure before the stop (check), 18 runs\n' +
      '    balance is -1\n' +
      '    1. withdraw(amount: 101)\n' +
      '    replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative\n\n' +
      '2 laws: 1 passed, 0 failed, 1 did not run. Incomplete: other laws can be missing. Exit 2.\n',
  );
});

test('textReport: a pass, the replay with --runner, a started law and escaped text', () => {
  assert.equal(textReport([{ law: 'a', file: 'f', state: 'passed', seed: '1', runs: 1 }], 0), 'PASSED a, seed 1, 1 run\n\n1 law: 1 passed, 0 failed. No failure was found. Exit 0.\n');
  assert.match(textReport([failed], 1, { runner: 'vitest' }), /--law=balance_never_negative --runner=vitest\n/);
  const started: LawRecord = { law: 'h', file: 'f', state: 'started', seed: '3' };
  assert.match(textReport([started], 2), /^DID NOT RUN h, seed 3\n {2}the test process ended or the runner stopped the test before the law finished\n/);
  assert.match(textReport([started], 2, { limit: 2 }), /^DID NOT RUN h, seed 3\n {2}the time limit of 2 seconds was reached before the law finished, or its test process ended earlier\n/);
  const odd = textReport([{ law: 'x', file: 'f', state: 'did not run', cause: 'line\u001b one\nline two\u202e' }], 2);
  assert.match(odd, /^DID NOT RUN x\n {2}line\\x1b one\n {2}line two\\u202e\n/);
  assert.match(textReport([], 2), /^0 laws: 0 passed, 0 failed, 0 did not run\. Incomplete/);
});

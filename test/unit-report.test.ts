import assert from 'node:assert/strict';
import { test } from 'node:test';
import { failureBlock } from '../src/report.ts';
import type { Report } from '../src/types.ts';

const failed: Report = {
  name: 'balance_never_negative',
  status: 'failed',
  reason: 'check',
  message: 'balance is -1',
  seed: 48213n,
  runs: 17,
  steps: [
    { action: 'deposit', input: { amount: '5', note: '"a\\u001b\u202e"' }, rejected: true },
    { action: 'withdraw', input: { amount: '101' }, rejected: false },
  ],
};

test('failureBlock: the RP-5 block with numbered steps, rejected marks and the replay line', () => {
  assert.equal(
    failureBlock(failed),
    [
      'FAILED balance_never_negative (check), seed 48213, 17 runs',
      '  balance is -1',
      '  1. deposit(amount: 5, note: "a\\u001b\\u202e") (rejected)',
      '  2. withdraw(amount: 101)',
      '  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative',
    ].join('\n'),
  );
});

test('failureBlock: no step, one run, and a message of several lines with a control character', () => {
  const r: Report = { ...failed, runs: 1, steps: [], message: 'first\nsecond \u001b; the failure did not repeat, so these are the original steps' };
  assert.equal(
    failureBlock(r),
    [
      'FAILED balance_never_negative (check), seed 48213, 1 run',
      '  first',
      '  second \\x1b; the failure did not repeat, so these are the original steps',
      '  no step ran',
      '  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative',
    ].join('\n'),
  );
});

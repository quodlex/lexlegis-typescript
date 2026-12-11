import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomChooser } from '../src/draw.ts';
import { HookError } from '../src/errors.ts';
import { action } from '../src/law.ts';
import { Rng } from '../src/prng.ts';
import { hookFailureText } from '../src/report.ts';
import { runOnce } from '../src/run.ts';
import type { Report } from '../src/types.ts';
import { law, newCtx } from './helpers.ts';

// The message of a hook failure (HK-6): the lines that runOnce builds, and the text that lawTest adds.

const go = () => action('go', {}, () => {});

/** The HookError of one run of a law with these hooks. */
async function hookError(hooks: { beforeRun?: () => unknown; afterRun?: () => unknown }, actions = () => [go()]): Promise<HookError> {
  const l = law({ actions, ...(hooks as object) });
  try {
    await runOnce(newCtx(l), randomChooser(new Rng(1n)));
  } catch (e) {
    assert.ok(e instanceof HookError);
    return e;
  }
  assert.fail('no hook failure');
}

test('hook message: law, hook, run number, constructor name and message, and the cause', async () => {
  const thrown = new TypeError('connection is closed');
  const e = await hookError({ afterRun: () => { throw thrown; } });
  assert.equal(e.name, 'HookError');
  assert.equal(e.message, 'lexlegis: hook failure: law made, afterRun, run 1: TypeError: connection is closed');
  assert.equal(e.cause, thrown);
});

test('hook message: values that are not an Error, and values that cannot become text', async () => {
  const table: [unknown, string][] = [
    [undefined, 'undefined: undefined'],
    ['text', 'string: text'],
    [42, 'number: 42'],
    [Object.create(null), 'object: the value could not be converted to text'],
  ];
  const getter = new Error('hidden');
  Object.defineProperty(getter, 'message', { get: () => { throw new Error('no'); } });
  table.push([getter, 'object: the value could not be converted to text']);
  for (const [value, text] of table) {
    const e = await hookError({ beforeRun: () => { throw value; } });
    assert.equal(e.message, `lexlegis: hook failure: law made, beforeRun, run 1: ${text}`);
    assert.equal(e.cause, value);
  }
});

test('hook message: both hooks on two lines, beforeRun first, and a configuration error on the next line', async () => {
  const both = await hookError({ beforeRun: () => { throw new Error('b'); }, afterRun: () => { throw new Error('a'); } });
  assert.deepEqual(both.message.split('\n'), [
    'lexlegis: hook failure: law made, beforeRun, run 1: Error: b',
    'lexlegis: hook failure: law made, afterRun, run 1: Error: a',
  ]);
  const config = await hookError({ afterRun: () => { throw new Error('a'); } }, () => []);
  assert.deepEqual(config.message.split('\n'), [
    'lexlegis: hook failure: law made, afterRun, run 1: Error: a',
    'lexlegis: configuration error: law made, actions(): it returned no action. A law needs at least one action',
  ]);
});

test('hookFailureText: the seed after runs that passed, or the failure found before the hook failed', () => {
  const cause = 'lexlegis: hook failure: law w, afterRun, run 18: Error: connection lost';
  assert.equal(hookFailureText(cause, 7n), `${cause}\nseed 7`);
  const found: Report = {
    name: 'w', status: 'failed', reason: 'check', message: 'balance is -1', seed: 7n, runs: 18,
    steps: [{ action: 'withdraw', input: { amount: '101' }, rejected: false }],
  };
  assert.equal(
    hookFailureText(`${cause}\u001b`, 7n, found),
    [
      `${cause}\\x1b`,
      'failure before the stop (check), seed 7, 18 runs',
      '  balance is -1',
      '  1. withdraw(amount: 101)',
      '  replay: LEXLEGIS_SEED=7 npx --no -- lexlegis --law=w',
    ].join('\n'),
  );
});

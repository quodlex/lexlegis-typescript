import assert from 'node:assert/strict';
import { test } from 'node:test';
import { copyFixture, expectExit, runRunner, type Runner } from './helpers/project.ts';

/** Smoke cases of the fixture helper: the skeleton wallet fixture under one runner. */
export function helperCases(runner: Runner): void {
  test(`helper: the wallet law passes under ${runner}`, async () => {
    const r = await runRunner(copyFixture('foundation/wallet', runner), { files: ['laws/wallet.test.ts'] });
    expectExit(r, 0);
    // node:test names the test. Vitest names only the file when it passes.
    assert.match(r.stdout, runner === 'node' ? /balance_never_negative/ : /Tests\s+1 passed/);
  });

  test(`helper: the wallet law with the bug fails under ${runner}`, async () => {
    const r = await runRunner(copyFixture('foundation/wallet', runner), {
      files: ['laws/wallet.test.ts'],
      env: { WALLET_BUG: '1' },
    });
    expectExit(r, 1);
    assert.match(r.stdout + r.stderr, /balance is -1/);
  });
}

import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { copyFixture, expectExit, runCommand, type JsonReport, type Project, type Runner } from '../helpers/project.ts';

// The Wallet case of the specification (RP-11, the wallet criteria of RP-2), through the command.

const LAW = 'balance_never_negative';

/** The fixture with only the law file of one ending. */
function wallet(dir: 'wallet' | 'wallet-fixed', runner: Runner, ending: 'ts' | 'mjs'): Project {
  const p = copyFixture(`conformance/${dir}`, runner);
  rmSync(join(p.dir, 'laws', `wallet.test.${ending === 'ts' ? 'mjs' : 'ts'}`));
  return p;
}

/** Runs the command with `--runner` and `--json`. The seed comes from `seed`, or the command chooses one. */
async function run(p: Project, seed?: string) {
  const json = join(p.dir, 'report.json');
  const r = await runCommand(p, [`--runner=${p.runner}`, `--json=${json}`], { env: seed === undefined ? {} : { LEXLEGIS_SEED: seed } });
  const report = existsSync(json) ? (JSON.parse(readFileSync(json, 'utf8')) as JsonReport) : undefined;
  return { ...r, law: report?.laws.find((l) => l.name === LAW) };
}

export function walletCase(runner: Runner): void {
  for (const ending of ['ts', 'mjs'] as const) {
    test(`Wallet case: the faulty wallet fails with check and exit 1, its seed repeats the steps, and the fixed wallet passes, .test.${ending} under ${runner}`, async () => {
      const faulty = wallet('wallet', runner, ending);
      const bad = await run(faulty);
      expectExit(bad, 1);
      assert.equal(bad.law?.status, 'failed', bad.stdout);
      assert.equal(bad.law?.reason, 'check');
      assert.equal(bad.law?.message, 'balance is -1');
      // The check runs after each step, so the last step is the one that leaves -1.
      assert.equal(bad.law?.steps?.at(-1)?.action, 'withdraw', bad.stdout);
      const seed = /^FAILED balance_never_negative \(check\), seed ([0-9]+), /m.exec(bad.stdout)?.[1];
      assert.ok(seed, bad.stdout);
      assert.ok(bad.stdout.includes(`replay: LEXLEGIS_SEED=${seed} npx --no -- lexlegis --law=${LAW} --runner=${runner}`), bad.stdout);

      const again = await run(faulty, seed);
      expectExit(again, 1);
      assert.deepEqual(again.law?.steps, bad.law?.steps);
      assert.equal(again.stdout, bad.stdout);

      const good = await run(wallet('wallet-fixed', runner, ending));
      expectExit(good, 0);
      assert.equal(good.law?.status, 'passed');
      assert.equal(good.law?.runs, 500);
    });
  }
}

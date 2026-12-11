// DB-8 cases that depend on the test runner.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { expectExit, runCommand, type Runner } from '../helpers/project.ts';
import { dbProject, sql } from './db.ts';

export function walletInTable(runner: Runner): void {
  test(`DB-8: the wallet law with its balance in a table fails with the bug and passes without it, under the command with ${runner}`, async () => {
    await sql('DROP TABLE IF EXISTS wallets');
    await sql('CREATE TABLE wallets (id int PRIMARY KEY, balance int NOT NULL)');
    const p = dbProject('wallet', runner);
    const bad = await runCommand(p, [`--runner=${runner}`], { env: { WALLET_BUG: '1', LEXLEGIS_SEED: '1' } });
    expectExit(bad, 1);
    assert.match(bad.stdout, /^FAILED balance_never_negative \(check\), seed 1, [0-9]+ runs$/m);
    assert.ok(bad.stdout.includes('  balance is -1\n'), bad.stdout);
    const good = await runCommand(p, [`--runner=${runner}`], { env: { LEXLEGIS_SEED: '1' } });
    expectExit(good, 0);
    assert.match(good.stdout, /^PASSED balance_never_negative, seed 1, 500 runs$/m);
    // Every run was rolled back.
    assert.deepEqual(await sql('SELECT * FROM wallets'), []);
  });
}

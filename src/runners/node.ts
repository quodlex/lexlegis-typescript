import { test } from 'node:test';
import { ConfigurationError } from '../errors.ts';
import type { Law } from '../law.ts';
import { randomSeed, register, runTest } from '../lawtest.ts';

/** Registers one node:test test for the law. The factory runs once now to read the name, so keep it cheap. */
export function lawTest(factory: () => Law): void {
  if (process.env.VITEST) {
    throw new ConfigurationError('lawTest from @quodlex/lexlegis/node runs under Vitest. Import lawTest from @quodlex/lexlegis/vitest');
  }
  const reg = register(factory);
  void test(reg.name, (t) => runTest(factory, reg, { file: t.filePath ?? '', env: process.env, fresh: randomSeed }));
}

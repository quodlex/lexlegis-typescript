import { expect, test } from 'vitest';
import { ConfigurationError } from '../errors.ts';
import type { Law } from '../law.ts';
import { randomSeed, register, runTest } from '../lawtest.ts';

/** Registers one Vitest test for the law, with no time limit, no retry and never concurrently (ADR 0004 amendment 5). The factory runs once now to read the name, so keep it cheap. */
export function lawTest(factory: () => Law): void {
  if (!process.env.VITEST) {
    throw new ConfigurationError('lawTest from @quodlex/lexlegis/vitest runs outside Vitest. Import lawTest from @quodlex/lexlegis/node');
  }
  const reg = register(factory);
  test(reg.name, { timeout: 0, retry: 0, concurrent: false }, (ctx) =>
    runTest(factory, reg, {
      file: ctx.task.file.filepath,
      env: process.env,
      fresh: randomSeed,
      counter: () => expect.getState().assertionCalls,
    }),
  );
}

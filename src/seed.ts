import { ConfigurationError } from './errors.ts';
import { show } from './thrown.ts';

const MAX_SEED = (1n << 63n) - 1n;

/** The value of LEXLEGIS_SEED: ASCII digits only, from 0 to 2^63 - 1 (RS-2). Leading zeros are valid. */
export function parseSeed(s: string): bigint {
  if (!/^\d+$/.test(s) || BigInt(s) > MAX_SEED) {
    throw new ConfigurationError(`LEXLEGIS_SEED is ${show(s)}, want ASCII digits only, a whole number from 0 to ${MAX_SEED}`);
  }
  return BigInt(s);
}

/** The seed of an execution: LEXLEGIS_SEED if it is set (also when empty), or else `fresh` limited to 63 bits (RS-1). */
export function readSeed(env: Record<string, string | undefined>, fresh: () => bigint): bigint {
  const text = env.LEXLEGIS_SEED;
  return text === undefined ? fresh() & MAX_SEED : parseSeed(text);
}

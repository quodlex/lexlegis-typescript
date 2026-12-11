import { parseArgs } from 'node:util';

export type RunnerName = 'node' | 'vitest';

export interface Options {
  json?: string;
  law?: string;
  runner?: RunnerName;
  /** Seconds. 0 means no limit (ADR 0005). */
  timeout: number;
}

export const USAGE = 'usage: lexlegis [--json=<file>] [--law=<name>] [--runner=node|vitest] [--timeout=<seconds>]';

/** A wrong command line (RP-10). The message says what is wrong. */
export class UsageError extends Error {}

/**
 * Parses the command line in strict mode (RP-10). Only the form `--option=value` is accepted, once for each
 * option, with a value that is not empty.
 */
export function parseOptions(args: string[]): Options {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      strict: true,
      allowPositionals: false,
      tokens: true,
      options: { json: { type: 'string' }, law: { type: 'string' }, runner: { type: 'string' }, timeout: { type: 'string' } },
    });
  } catch (e) {
    throw new UsageError((e as Error).message);
  }
  checkTokens(parsed.tokens);
  const { json, law, runner, timeout } = parsed.values;
  if (runner !== undefined && runner !== 'node' && runner !== 'vitest') {
    throw new UsageError(`--runner is "${runner}", want node or vitest`);
  }
  if (timeout !== undefined && !/^\d+$/.test(timeout)) {
    throw new UsageError(`--timeout is "${timeout}", want a whole number of seconds, 0 or more`);
  }
  return {
    ...(json !== undefined ? { json } : {}),
    ...(law !== undefined ? { law } : {}),
    ...(runner !== undefined ? { runner } : {}),
    timeout: timeout === undefined ? 600 : Number(timeout),
  };
}

/** Each option once, in the form `--option=value`, with a value that is not empty, and no `--`. */
function checkTokens(tokens: NonNullable<ReturnType<typeof parseArgs>['tokens']>): void {
  const seen = new Set<string>();
  for (const t of tokens) {
    if (t.kind === 'option-terminator') throw new UsageError('the argument "--" is not accepted');
    if (t.kind !== 'option') continue;
    if (seen.has(t.name)) throw new UsageError(`option --${t.name} is repeated`);
    seen.add(t.name);
    if (!t.inlineValue) throw new UsageError(`option --${t.name} needs the form --${t.name}=<value>`);
    if (t.value === '') throw new UsageError(`option --${t.name} needs a value`);
  }
}

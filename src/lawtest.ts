import { randomUUID } from 'node:crypto';
import { linkSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { runLaw } from './engine.ts';
import { ConfigurationError, HookError } from './errors.ts';
import { escape } from './escape.ts';
import type { Law } from './law.ts';
import { lawNameOf } from './name.ts';
import type { LawRecord } from './record.ts';
import { failureBlock, hookFailureText } from './report.ts';
import { readSeed } from './seed.ts';
import { causeLines, describeThrown, show } from './thrown.ts';
import type { Report } from './types.ts';
import { callFactory } from './validate.ts';

// The glue that both runner entry points call. Only this module and the entry points read the environment.

export interface Registration {
  name: string;
  first: Law;
}

/** The registration call (LA-8): checks the factory, calls it once and derives the law name. */
export function register(factory: unknown): Registration {
  if (typeof factory !== 'function') {
    throw new ConfigurationError(`lawTest needs a function that returns a new law object, got ${show(factory)}`);
  }
  try {
    const first = callFactory(factory as () => unknown, undefined, new WeakSet());
    return { name: lawNameOf(first), first };
  } catch (e) {
    // RP-6: this error reaches the runner output when the file loads, outside runTest.
    if (e instanceof ConfigurationError) e.message = escape(e.message, true);
    throw e;
  }
}

/** A random 64-bit seed from the platform's secure random source. */
export const randomSeed = (): bigint => crypto.getRandomValues(new BigUint64Array(1))[0] as bigint;

export interface TestStart {
  /** The absolute path of the test file. */
  file: string;
  env: Record<string, string | undefined>;
  counter?: () => number;
  /** The random source of a new seed (RS-2). */
  fresh: () => bigint;
}

/**
 * The body of the test of one law, in the order of the Records section of the reporting PRD. With a report
 * directory it writes a `started` record first and the final record last. It throws if the law did not pass.
 */
export async function runTest(factory: () => unknown, reg: Registration, start: TestStart): Promise<void> {
  const dir = start.env.LEXLEGIS_REPORT_DIR || undefined;
  const record: LawRecord = { law: reg.name, file: start.file, state: 'started' };
  const file = dir === undefined ? undefined : join(dir, `${randomUUID()}.json`);
  const save = (flag?: 'wx') => {
    if (file !== undefined) writeRecord(file, record, flag);
  };
  save('wx');
  // The --law filter (RP-9): a law that is not selected passes with no factory call and no hook, and is not skipped,
  // so that the command still sees its name.
  const only = dir === undefined ? undefined : start.env.LEXLEGIS_LAW || undefined;
  if (only !== undefined && only !== reg.name) {
    record.state = 'filtered';
    save();
    return;
  }
  const stopped = dir === undefined ? undefined : readStop(dir, reg.name);
  let error: Error | undefined;
  if (stopped !== undefined) {
    error = new Error(`lexlegis: law ${reg.name} did not run: law ${stopped} had a hook failure`);
    Object.assign(record, { state: 'did not run', cause: error.message });
  } else {
    error = await runRecorded(factory, reg, start, record, save, dir);
  }
  finish(save, error);
}

/** Runs the law and fills the record. Returns the error that the test throws, or undefined if the law passed. */
async function runRecorded(
  factory: () => unknown,
  reg: Registration,
  start: TestStart,
  record: LawRecord,
  save: () => void,
  dir: string | undefined,
): Promise<Error | undefined> {
  let seed: bigint | undefined;
  try {
    // RS-2: after the --law filter and the stop file, before the second factory call.
    seed = readSeed(start.env, start.fresh);
    record.seed = String(seed);
    save();
    const r = await runLaw(factory, { seed, first: reg.first, ...(start.counter ? { counter: start.counter } : {}) });
    record.state = r.status;
    record.runs = r.runs;
    if (r.status !== 'failed') return undefined;
    Object.assign(record, failureFields(r));
    return new Error(failureBlock(r));
  } catch (e) {
    // A configuration error or a hook failure: the law did not run. It keeps a failure found before it (HK-5, RS-7).
    if (!(e instanceof ConfigurationError || (e instanceof HookError && seed !== undefined))) throw e;
    return didNotRun(e, reg.name, record, seed, dir);
  }
}

function didNotRun(
  e: ConfigurationError | HookError,
  law: string,
  record: LawRecord,
  seed: bigint | undefined,
  dir: string | undefined,
): Error {
  const found = e.found;
  const error = e instanceof ConfigurationError ? e.within(`law ${law}`) : e;
  Object.assign(record, { state: 'did not run', cause: error.message, ...(found ? { runs: found.runs, ...failureFields(found) } : {}) });
  if (seed !== undefined && (found || e instanceof HookError)) error.message = hookFailureText(error.message, seed, found);
  // HK-5: later laws under the command do not start.
  if (e instanceof HookError && dir !== undefined) stopLater(dir, law, error);
  return error;
}

function stopLater(dir: string, law: string, error: Error): void {
  try {
    writeStop(dir, law);
  } catch (stopError) {
    // A record error: the record stays started (RP-3), and the runner output keeps the hook failure.
    (stopError as Error).message = escape(`${(stopError as Error).message}\n${error.message}`, true);
    throw stopError;
  }
}

/** Saves the final record, then throws the error of the law, if any. */
function finish(save: () => void, error: Error | undefined): void {
  try {
    save();
  } catch (recordErr) {
    // A record error: the record stays started (RP-3), and the runner output keeps the result of the law.
    if (error) (recordErr as Error).message = escape(`${(recordErr as Error).message}\n${error.message}`, true);
    throw recordErr;
  }
  if (error) {
    const causes = causeLines(error);
    // RP-6: no control or format character from a law reaches the runner output.
    error.message = escape(causes ? `${error.message}\n${causes}` : error.message, true);
    throw error;
  }
}

const failureFields = (r: Report): Partial<LawRecord> => ({
  reason: r.reason,
  message: r.message,
  steps: (r.steps ?? []).map((s) => ({ action: s.action, input: s.input, rejected: s.rejected })),
});

const recordError = (law: string, e: unknown) =>
  new Error(`lexlegis: record error: law ${law}: ${describeThrown(e)}`, { cause: e });

/**
 * The name of the law in the stop file of the report directory, or undefined if there is no stop file (HK-5).
 * Any other failure to read it is a record error.
 */
function readStop(dir: string, law: string): string | undefined {
  try {
    return readFileSync(join(dir, 'stop'), 'utf8');
  } catch (e) {
    if ((e as { code?: unknown }).code === 'ENOENT') return undefined;
    throw recordError(law, e);
  }
}

/**
 * Creates the stop file with the law name (HK-5). A temporary file is linked to `stop`, so the first writer wins and
 * no reader sees a part of the file. `EEXIST` means that another law won. Any other failure is a record error.
 */
function writeStop(dir: string, law: string): void {
  const tmp = join(dir, `${randomUUID()}.stop`);
  try {
    writeFileSync(tmp, law, { mode: 0o600, flag: 'wx' });
    linkSync(tmp, join(dir, 'stop'));
  } catch (e) {
    if ((e as { code?: unknown }).code !== 'EEXIST') throw recordError(law, e);
  } finally {
    rmSync(tmp, { force: true });
  }
}

/**
 * Writes the record with mode 0600. `wx` creates the file and fails if it exists. Otherwise the record is
 * written to a temporary file and renamed over the file, so no partial record remains.
 */
function writeRecord(file: string, record: LawRecord, flag?: 'wx'): void {
  try {
    if (flag) {
      writeFileSync(file, JSON.stringify(record), { mode: 0o600, flag });
    } else {
      writeFileSync(`${file}.tmp`, JSON.stringify(record), { mode: 0o600 });
      renameSync(`${file}.tmp`, file);
    }
  } catch (e) {
    throw recordError(record.law, e);
  }
}

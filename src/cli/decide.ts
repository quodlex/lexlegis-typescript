import { relative } from 'node:path';
import { escape } from '../escape.ts';
import type { LawRecord, RecordState } from '../record.ts';

// The exit code decision of ADR 0004 and RP-3, over the tests that the runner reported and the records. Pure.

/** A test that the runner reported. `file` is the absolute path, `name` the name without `describe` titles. */
export interface Reported {
  file: string;
  name: string;
  state: 'passed' | 'failed' | 'skipped';
  /** The runner error of a failed test, as the runner gives it. */
  error?: string;
}

/** What the runner reported. */
export interface RunnerResult {
  tests: Reported[];
  /** Files that failed to load, or that reported an error outside a test, with the runner error. */
  failedFiles: { file: string; error: string }[];
  /** Errors outside any test or file, as the runner gives them. */
  errors: string[];
}

/** A record file of the report directory: the record, or why it cannot be read. */
export type ReadRecord = { path: string; record: LawRecord } | { path: string; error: string };

/** A reason for exit code 2. `text` is lexlegis text, `raw` a runner error that the command relays as it is. */
export interface Cause {
  text: string;
  raw?: string;
}

export interface Decision {
  code: 0 | 1 | 2;
  causes: Cause[];
  /** The selected laws with a readable record and a unique name, in name order (by UTF-16 code units). No `filtered` record. */
  laws: LawRecord[];
}

export interface DecideInput {
  cwd: string;
  lawFiles: string[];
  run: RunnerResult;
  records: ReadRecord[];
  law?: string;
  /** An interrupt or the time limit stopped the run, so laws that never started are not causes of their own. */
  stopped?: boolean;
}

const STATES = new Set<RecordState>(['started', 'passed', 'failed', 'filtered', 'did not run']);
const isString = (v: unknown): v is string => typeof v === 'string';
const isRuns = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const isSeed = (v: unknown) => isString(v) && /^(0|[1-9]\d*)$/.test(v);
const isJson = (v: unknown) => {
  if (!isString(v)) return false;
  try {
    JSON.parse(v);
    return true;
  } catch {
    return false;
  }
};
const isSteps = (v: unknown) =>
  Array.isArray(v) &&
  v.every(
    (s: Record<string, unknown>) =>
      typeof s === 'object' && s !== null && isString(s.action) && typeof s.rejected === 'boolean' &&
      typeof s.input === 'object' && s.input !== null && Object.values(s.input).every(isJson),
  );

function fail(what: string): never {
  throw new Error(`the record has ${what}`);
}

/** The optional fields, each of the right form when it is there. */
function checkFields(r: Record<string, unknown>): void {
  if (r.seed !== undefined && !isSeed(r.seed)) fail('a seed that is not decimal digits');
  if (r.runs !== undefined && !isRuns(r.runs)) fail('runs that are not a whole number');
  if (r.message !== undefined && !isString(r.message)) fail('a message that is not text');
  if (r.cause !== undefined && !isString(r.cause)) fail('a cause that is not text');
  if (r.reason !== undefined && !['check', 'error', 'vacuous'].includes(r.reason as string)) fail('an unknown reason');
  if (r.steps !== undefined && !isSteps(r.steps)) fail('steps of the wrong form');
}

/** The fields that the state, or a kept failure, needs. */
function checkComplete(r: Record<string, unknown>): void {
  if (r.state === 'passed' && (r.seed === undefined || r.runs === undefined)) fail('no seed or runs for a passed law');
  if (r.state === 'failed' && [r.seed, r.runs, r.reason, r.message, r.steps].includes(undefined)) fail('a failed law with a missing field');
  if (r.state === 'did not run' && r.cause === undefined) fail('no cause for a law that did not run');
  if (r.reason !== undefined && [r.seed, r.runs, r.message, r.steps].includes(undefined)) fail('a kept failure with a missing field');
}

/**
 * Parses and checks a record file. The command writes seeds and inputs into the JSON report as they are, so a
 * record must hold digits for the seed and JSON text for each input. Throws if the record is not valid.
 */
export function parseRecord(text: string): LawRecord {
  const r = JSON.parse(text) as Record<string, unknown>;
  if (typeof r !== 'object' || r === null || Array.isArray(r)) fail('no object');
  if (!isString(r.law) || !isString(r.file)) fail('no law name or file');
  if (!STATES.has(r.state as RecordState)) fail('an unknown state');
  checkFields(r);
  checkComplete(r);
  return r as unknown as LawRecord;
}

function byName(a: LawRecord, b: LawRecord): number {
  if (a.law < b.law) return -1;
  return a.law > b.law ? 1 : 0;
}

const key = (file: string, name: string) => JSON.stringify([file, name]);
// RP-6: a line break in a name is escaped. The cause keeps its own line breaks.
const show = (cwd: string, file: string) => escape(relative(cwd, file) || file);
const test = (cwd: string, file: string, name: string) => `test ${escape(name)} in ${show(cwd, file)}`;
const rawOf = (error: string | undefined) => (error ? { raw: error } : {});

/** Laws with more than one `lawTest` call. */
function nameCauses(cwd: string, names: Map<string, LawRecord[]>): Cause[] {
  const causes: Cause[] = [];
  for (const [name, same] of names) {
    if (same.length > 1) causes.push({ text: `law ${name} has ${same.length} lawTest calls, a law name must be unique: ${same.map((r) => show(cwd, r.file)).join(', ')}` });
  }
  return causes;
}

/** Records of laws that did not finish or did not run, or whose test the runner did not report. */
function recordCauses(input: DecideInput, records: LawRecord[]): Cause[] {
  const reported = new Set(input.run.tests.map((t) => key(t.file, t.name)));
  const causes: Cause[] = [];
  for (const r of records) {
    const seed = r.seed === undefined ? '' : `, seed ${r.seed}`;
    if (r.state === 'started') {
      causes.push({ text: `law ${r.law} did not finish${seed}: the test process ended or the runner stopped the test before the law finished` });
      continue;
    }
    if (r.state === 'did not run') causes.push({ text: `law ${r.law} did not run: ${r.cause ?? ''}` });
    if (!input.stopped && !reported.has(key(r.file, r.law))) {
      causes.push({ text: `the record of law ${r.law} names ${test(input.cwd, r.file, r.law)}, which the runner did not report` });
    }
  }
  return causes;
}

/** Reported tests that were skipped, that are not laws, or whose failure no record explains. */
function testCauses(input: DecideInput, records: LawRecord[]): Cause[] {
  const linked = new Map<string, LawRecord[]>();
  for (const r of records) linked.set(key(r.file, r.law), [...(linked.get(key(r.file, r.law)) ?? []), r]);
  const causes: Cause[] = [];
  for (const t of input.run.tests) {
    const own = linked.get(key(t.file, t.name)) ?? [];
    const name = test(input.cwd, t.file, t.name);
    if (t.state === 'skipped') {
      if (!input.stopped) causes.push({ text: `${name} was skipped. A skipped law did not run, and laws/ must hold no other test` });
    } else if (own.length === 0) {
      causes.push({ text: `${name} ${t.state} and has no record. It is not a law, and laws/ must hold no other test`, ...rawOf(t.error) });
    } else if (t.state === 'failed' && own.every((r) => r.state === 'passed' || r.state === 'filtered')) {
      causes.push({ text: `${name} failed, and no failed law record explains it`, ...rawOf(t.error) });
    }
  }
  return causes;
}

/** Runner errors outside a test, and law files that nothing came from. */
function fileCauses(input: DecideInput, records: LawRecord[]): Cause[] {
  const { run } = input;
  const causes: Cause[] = [];
  for (const f of run.failedFiles) {
    causes.push({ text: `the law file ${show(input.cwd, f.file)} failed to load, or the runner reported an error outside a test`, raw: f.error });
  }
  for (const e of run.errors) causes.push({ text: 'the runner reported an error outside a test', raw: e });
  const seen = new Set([...run.tests.map((t) => t.file), ...records.map((r) => r.file), ...run.failedFiles.map((f) => f.file)]);
  for (const f of input.lawFiles) {
    if (!input.stopped && !seen.has(f)) causes.push({ text: `the law file ${show(input.cwd, f)} has no record and no test that the runner reported` });
  }
  return causes;
}

/** No law was selected. */
function noSelectionCause(records: LawRecord[], law: string | undefined): Cause {
  if (law === undefined) return { text: 'no record of a law exists' };
  // Code-unit order, as for the laws, so the output does not depend on the locale.
  const known = [...new Set(records.map((r) => r.law))].sort();
  return { text: `--law=${law} matches no law. Known laws: ${known.length ? known.join(', ') : 'none'}` };
}

/** The exit code (ADR 0004, RP-3, RP-4, RP-9). Code 2 wins, and 0 needs one or more selected records that all passed. */
export function decide(input: DecideInput): Decision {
  const { law } = input;
  const causes: Cause[] = [];
  const records: LawRecord[] = [];
  for (const r of input.records) {
    if ('error' in r) causes.push({ text: `the record ${r.path} cannot be read: ${r.error}` });
    else records.push(r.record);
  }

  const names = new Map<string, LawRecord[]>();
  for (const r of records) names.set(r.law, [...(names.get(r.law) ?? []), r]);
  causes.push(...nameCauses(input.cwd, names), ...recordCauses(input, records), ...testCauses(input, records), ...fileCauses(input, records));

  const selected = records.filter((r) => (law === undefined ? r.state !== 'filtered' : r.law === law)).sort(byName);
  // After a stop, the selected law can be in a file that never started.
  if (selected.length === 0 && !input.stopped) causes.push(noSelectionCause(records, law));
  // A law whose name is not unique is not listed, so it is never shown as passed (RP-4).
  const laws = selected.filter((r) => r.state !== 'filtered' && names.get(r.law)?.length === 1);
  if (causes.length > 0) return { code: 2, causes, laws };
  return { code: laws.some((r) => r.state === 'failed') ? 1 : 0, causes, laws };
}

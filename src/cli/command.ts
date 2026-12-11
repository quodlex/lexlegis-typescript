import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { escape } from '../escape.ts';
import { describeThrown } from '../thrown.ts';
import { parseOptions, UsageError, USAGE, type Options, type RunnerName } from './args.ts';
import { decide, parseRecord, type Cause, type Decision, type ReadRecord, type RunnerResult } from './decide.ts';
import { chooseRunner, findLawFiles, testFilter } from './discover.ts';
import { clearJsonPath, jsonReport, writeJson } from './json.ts';
import { runNode } from './node-runner.ts';
import { textReport } from './text.ts';
import { runVitest } from './vitest-runner.ts';

/** A stream that the command writes to. */
export interface Writer {
  write(text: string): unknown;
}

type ProcessEvent = 'SIGINT' | 'SIGTERM' | 'exit';

/** The process events that the command listens to while the runner runs. `main` passes `process`. */
export interface ProcessEvents {
  on(event: ProcessEvent, listener: () => void): unknown;
  off(event: ProcessEvent, listener: () => void): unknown;
}

/** A cause on standard error, escaped, with each further line indented, then the runner error as it is (RP-3, RP-6). */
function writeCause(stderr: Writer, c: Cause): void {
  stderr.write(`lexlegis: ${escape(c.text, true).replaceAll('\n', '\n  ')}\n`);
  if (c.raw) stderr.write(c.raw.endsWith('\n') ? c.raw : `${c.raw}\n`);
}

/** The `.json` files of the report directory, parsed and checked. The command reads no other file. */
function readRecords(dir: string): ReadRecord[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try {
        return { path: f, record: parseRecord(readFileSync(join(dir, f), 'utf8')) };
      } catch (e) {
        return { path: f, error: (e as Error).message };
      }
    });
}

/**
 * The `lexlegis` command (ADR 0004, ADR 0005, the reporting PRD). `env` is the environment of this process,
 * which the runner and its test processes inherit: the command sets the internal values in it. Returns the exit code.
 */
export async function runCommand(
  args: string[],
  stdout: Writer,
  stderr: Writer,
  env: NodeJS.ProcessEnv,
  events: ProcessEvents,
  cwd: string,
): Promise<number> {
  try {
    return await command(args, stdout, stderr, env, events, cwd);
  } catch (e) {
    // Exit code 1 means that a law failed, so any other failure gives 2 (ADR 0004).
    writeCause(stderr, { text: 'the command failed', raw: e instanceof Error && e.stack ? e.stack : describeThrown(e) });
    return 2;
  }
}

/** What the command runs, once the command line and the project are checked. */
interface Plan {
  o: Options;
  runner: RunnerName;
  json: string | undefined;
  files: string[];
}

/** Checks the command line and the project. Returns the plan, or exit code 2 after the cause is written. */
function prepare(args: string[], stderr: Writer, env: NodeJS.ProcessEnv, cwd: string): Plan | number {
  // A one-line cause: a line break in it, such as in a path, is escaped too (RP-6).
  const stop = (text: string) => {
    writeCause(stderr, { text: escape(text) });
    return 2;
  };
  let o: Options;
  try {
    o = parseOptions(args);
  } catch (e) {
    if (!(e instanceof UsageError)) throw e;
    stderr.write(`lexlegis: ${escape(e.message)}\n${USAGE}\n`);
    return 2;
  }
  const filter = testFilter(env.NODE_OPTIONS);
  if (filter) return stop(`NODE_OPTIONS holds ${filter}, which would make the runner leave out laws. Remove it, and use --law to run one law`);
  let runner;
  try {
    runner = chooseRunner(cwd, o.runner);
  } catch (e) {
    return stop((e as Error).message);
  }
  const json = o.json === undefined ? undefined : resolve(cwd, o.json);
  if (json !== undefined) {
    const why = clearJsonPath(json);
    if (why) return stop(why);
  }
  let files;
  try {
    files = findLawFiles(cwd);
  } catch (e) {
    return stop((e as Error).message);
  }
  if (files.length === 0) return stop('no law file in laws/. A law file is under laws/ and ends in .test.ts, .test.mts, .test.js, .test.mjs or .test.cjs');
  return { o, runner, json, files };
}

/** Sets an environment value, or removes it when it is undefined. */
function setEnv(env: NodeJS.ProcessEnv, name: string, value: string | undefined): void {
  if (value === undefined) Reflect.deleteProperty(env, name);
  else env[name] = value;
}

/** Calls `onLimit` after `seconds`. No timer for 0. */
function startTimer(seconds: number, onLimit: () => void): ReturnType<typeof setTimeout> | undefined {
  // setTimeout takes at most 2^31 - 1 milliseconds, about 24.8 days, so a longer limit is no limit (ADR 0005).
  return seconds > 0 && seconds * 1000 <= 2 ** 31 - 1 ? setTimeout(onLimit, seconds * 1000) : undefined;
}

/** Writes the reports for a finished or stopped run, and returns the exit code. */
function report(plan: Plan, d: Decision, stopped: 'interrupt' | 'limit' | undefined, stdout: Writer, stderr: Writer): number {
  const { o, json } = plan;
  if (stopped === 'interrupt') d.causes.push({ text: 'the command was interrupted' });
  if (stopped === 'limit') d.causes.push({ text: `the time limit of ${o.timeout} seconds was reached. Give a larger --timeout if the laws need more time` });
  let code = d.causes.length > 0 ? 2 : d.code;
  if (code !== 2 && json !== undefined) {
    const why = writeJson(json, jsonReport(d.laws));
    if (why) {
      d.causes.push({ text: escape(why) });
      code = 2;
    }
  }
  stdout.write(textReport(d.laws, code, { ...(o.runner ? { runner: o.runner } : {}), ...(stopped === 'limit' ? { limit: o.timeout } : {}) }));
  for (const c of d.causes) writeCause(stderr, c);
  return code;
}

async function command(args: string[], stdout: Writer, stderr: Writer, env: NodeJS.ProcessEnv, events: ProcessEvents, cwd: string): Promise<number> {
  const plan = prepare(args, stderr, env, cwd);
  if (typeof plan === 'number') return plan;
  const { o, runner, files } = plan;

  const dir = mkdtempSync(join(tmpdir(), 'lexlegis-'));
  // The records can hold secrets, so an exit from an uncaught error also removes them.
  const removeDir = () => rmSync(dir, { recursive: true, force: true });
  events.on('exit', removeDir);
  const before = { dir: env.LEXLEGIS_REPORT_DIR, law: env.LEXLEGIS_LAW };
  env.LEXLEGIS_REPORT_DIR = dir;
  setEnv(env, 'LEXLEGIS_LAW', o.law);
  const ac = new AbortController();
  let stopped: 'interrupt' | 'limit' | undefined;
  let signalled: number | undefined;
  let again = () => {};
  const secondSignal = new Promise<'again'>((r) => (again = () => r('again')));
  const interrupt = () => {
    // A second signal ends the command at once, in case the runner does not stop (ADR 0004 amendment 4).
    if (signalled !== undefined) {
      // npx forwards the Ctrl-C that the terminal also sends to the command, so a repeat within half a second is the same interrupt.
      if (performance.now() - signalled < 500) return;
      again();
      return;
    }
    signalled = performance.now();
    stopped ??= 'interrupt';
    ac.abort();
  };
  events.on('SIGINT', interrupt);
  events.on('SIGTERM', interrupt);
  const timer = startTimer(o.timeout, () => {
    stopped ??= 'limit';
    ac.abort();
  });
  try {
    let run: RunnerResult | 'again';
    try {
      run = await Promise.race([(runner === 'node' ? runNode : runVitest)(files, cwd, ac.signal), secondSignal]);
    } catch (e) {
      writeCause(stderr, { text: 'the runner cannot start or failed', raw: e instanceof Error ? e.message : describeThrown(e) });
      return 2;
    }
    if (run === 'again') {
      stderr.write('lexlegis: the command was interrupted again and stopped without a report\n');
      return 2;
    }
    const d = decide({ cwd, lawFiles: files, run, records: readRecords(dir), stopped: stopped !== undefined, ...(o.law !== undefined ? { law: o.law } : {}) });
    return report(plan, d, stopped, stdout, stderr);
  } finally {
    clearTimeout(timer);
    events.off('SIGINT', interrupt);
    events.off('SIGTERM', interrupt);
    events.off('exit', removeDir);
    removeDir();
    setEnv(env, 'LEXLEGIS_REPORT_DIR', before.dir);
    setEnv(env, 'LEXLEGIS_LAW', before.law);
  }
}

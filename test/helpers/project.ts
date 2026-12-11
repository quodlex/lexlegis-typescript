import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { LawRecord } from '../../src/record.ts';

export type Runner = 'node' | 'vitest';

export interface Project {
  dir: string;
  runner: Runner;
}

export interface RunResult {
  /** The exit code, or null when a signal ended the child. */
  code: number | null;
  stdout: string;
  stderr: string;
  /** The records that lawTest wrote in the report directory. */
  records: LawRecord[];
  /** The directory that the child got as `OUT`. Fixtures write what they saw there. */
  out: string;
}

const root = join(import.meta.dirname, '..', '..');
const fixtures = join(root, 'test', 'fixtures');

/**
 * Copies `test/fixtures/<dir>` to a new temporary directory and links the package and Vitest into it.
 * For Vitest, each law file imports `@quodlex/lexlegis/vitest` in place of `@quodlex/lexlegis/node`.
 * shortcut: the directory is not removed; tests run in a throwaway container. Remove it if tests ever run on a host.
 */
export function copyFixture(dir: string, runner: Runner): Project {
  const project = mkdtempSync(join(tmpdir(), 'lexlegis-'));
  cpSync(join(fixtures, dir), project, { recursive: true });
  mkdirSync(join(project, 'node_modules', '@quodlex'), { recursive: true });
  symlinkSync(root, join(project, 'node_modules', '@quodlex', 'lexlegis'));
  symlinkSync(join(root, 'node_modules', 'vitest'), join(project, 'node_modules', 'vitest'));
  // As npm links the bin of an installed package.
  mkdirSync(join(project, 'node_modules', '.bin'));
  symlinkSync(join('..', '@quodlex', 'lexlegis', 'dist', 'cli', 'main.js'), join(project, 'node_modules', '.bin', 'lexlegis'));
  if (runner === 'vitest') {
    const laws = join(project, 'laws');
    for (const name of readdirSync(laws, { recursive: true, encoding: 'utf8' })) {
      const file = join(laws, name);
      if (!/\.[cm]?[jt]s$/.test(file)) continue;
      const text = readFileSync(file, 'utf8');
      writeFileSync(file, text.replace(/(['"])@quodlex\/lexlegis\/node\1/g, '$1@quodlex/lexlegis/vitest$1'));
    }
  }
  return { dir: project, runner };
}

/** The law files of the project, relative to it, in name order (the five endings of ADR 0004 amendment 2). */
export function lawFiles(project: Project): string[] {
  return readdirSync(join(project.dir, 'laws'), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.test\.(ts|mts|js|mjs|cjs)$/.test(f))
    .sort()
    .map((f) => join('laws', f));
}

/**
 * Runs the plain runner of the project on `files` (the runner's own discovery when empty).
 * The child gets no node:test context and no inherited LEXLEGIS_ value, so only `env` sets them.
 * It gets a new report directory in LEXLEGIS_REPORT_DIR, unless `env` sets it, and a new directory in OUT.
 */
export async function runRunner(project: Project, opts: { files?: string[]; env?: Record<string, string> } = {}): Promise<RunResult> {
  const args =
    project.runner === 'node'
      ? ['--test', ...(opts.files ?? [])]
      : [join(project.dir, 'node_modules', 'vitest', 'vitest.mjs'), 'run', ...(opts.files ?? [])];
  const reports = mkdtempSync(join(project.dir, 'reports-'));
  const out = mkdtempSync(join(project.dir, 'out-'));
  const env = { ...inheritedEnv(), NO_COLOR: '1', LEXLEGIS_REPORT_DIR: reports, OUT: out, ...opts.env };
  const r = await collect(project, process.execPath, args, env);
  const records = readdirSync(reports)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(reports, f), 'utf8')) as LawRecord);
  return { ...r, records, out };
}

const inheritedEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => key !== 'NODE_TEST_CONTEXT' && !key.startsWith('LEXLEGIS_') && !key.startsWith('VITEST')),
  );

/** Spawns `command` in the project and collects both streams. `onStart` gets the child, for example to send a signal. */
function collect(
  project: Project,
  command: string,
  args: string[],
  env: Record<string, string>,
  onStart?: (child: ChildProcess) => void,
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: project.dir, env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (d: string) => (stdout += d));
    child.stderr.setEncoding('utf8').on('data', (d: string) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    onStart?.(child);
  });
}

/**
 * Runs `node_modules/.bin/lexlegis` (or `command`, such as `npx`, with `args`) in the project. The child gets no
 * inherited LEXLEGIS_ value, NO_COLOR and a new directory in OUT. The command removes its records, so `records` is empty.
 */
export async function runCommand(
  project: Project,
  args: string[],
  opts: { env?: Record<string, string>; command?: string; signalWhen?: { file: string; signal: NodeJS.Signals; againAfter?: number } } = {},
): Promise<RunResult> {
  const out = mkdtempSync(join(project.dir, 'out-'));
  const env = { ...inheritedEnv(), NO_COLOR: '1', OUT: out, ...opts.env };
  const command = opts.command ?? join(project.dir, 'node_modules', '.bin', 'lexlegis');
  // signalWhen: sends the signal (again after `againAfter` milliseconds) to the command once a fixture has written OUT/<file>.
  const when = opts.signalWhen;
  const onStart = when
    ? (child: ChildProcess) => {
        const poll = setInterval(() => {
          if (!existsSync(join(out, when.file))) return;
          clearInterval(poll);
          child.kill(when.signal);
          if (when.againAfter !== undefined) setTimeout(() => child.kill(when.signal), when.againAfter);
        }, 50);
        child.on('close', () => clearInterval(poll));
      }
    : undefined;
  const r = await collect(project, command, args, env, onStart);
  return { ...r, records: [], out };
}

export interface JsonReport {
  spec: string;
  laws: { name: string; status: string; reason?: string; message?: string; seed: number; runs: number; steps?: { action: string; input: Record<string, unknown>; rejected: boolean }[] }[];
}

/**
 * Runs the command with `--runner=<runner>` and `--json=<project>/report.json`, and LEXLEGIS_SEED=1 unless `env`
 * sets it. `report` is the parsed JSON file, or undefined if the command wrote none.
 */
export async function runCommandJson(project: Project, args: string[] = [], env: Record<string, string> = {}): Promise<RunResult & { report?: JsonReport }> {
  const json = join(project.dir, 'report.json');
  const r = await runCommand(project, [`--runner=${project.runner}`, `--json=${json}`, ...args], { env: { LEXLEGIS_SEED: '1', ...env } });
  return existsSync(json) ? { ...r, report: JSON.parse(readFileSync(json, 'utf8')) as JsonReport } : r;
}

/** The pids of the processes whose environment holds `OUT=<out>`: the command, the runner and its test processes. */
export function processesOf(out: string): number[] {
  const want = `OUT=${out}\0`;
  return readdirSync('/proc')
    .filter((p) => /^[0-9]+$/.test(p))
    .filter((p) => {
      try {
        return readFileSync(join('/proc', p, 'environ'), 'utf8').includes(want);
      } catch {
        return false;
      }
    })
    .map(Number);
}

/** Asserts the exit code. On a mismatch the message holds both streams of the child. */
export function expectExit(r: RunResult, code: number): void {
  assert.equal(r.code, code, `exit code ${r.code}, want ${code}\n--- stdout\n${r.stdout}\n--- stderr\n${r.stderr}`);
}

/** The one record of `law`. Fails with both streams of the child if there is none or more than one. */
export function recordOf(r: RunResult, law: string): LawRecord {
  const found = r.records.filter((x) => x.law === law);
  assert.equal(found.length, 1, `${found.length} records of ${law}\n--- stdout\n${r.stdout}\n--- stderr\n${r.stderr}`);
  return found[0];
}

/** The lines that fixtures appended to `OUT/<name>`, or [] if the file does not exist. */
export function outLines(r: RunResult, name: string): string[] {
  try {
    return readFileSync(join(r.out, name), 'utf8').split('\n').filter((l) => l !== '');
  } catch {
    return [];
  }
}

import { relative } from 'node:path';
import type { Reporter, SerializedError, TestModule, Vitest } from 'vitest/node';
import type { Reported, RunnerResult } from './decide.ts';

// Drives Vitest (ADR 0004): the project configuration with the law files as `include`, no watch, one file at a
// time, no concurrent tests, and only this reporter. `vitest/node` is imported only here, when Vitest is the runner.

/** Vitest cannot start or run. The message goes to standard error with the runner error, and the code is 2. */
export class RunnerError extends Error {}

const errorText = (e: SerializedError) => {
  const where = [e.VITEST_TEST_PATH, e.VITEST_TEST_NAME].filter((v) => typeof v === 'string').join(' > ');
  const prefix = where ? `${where}: ` : '';
  return `${prefix}${e.stack ?? e.message}`;
};

function collect(modules: ReadonlyArray<TestModule>, errors: ReadonlyArray<SerializedError>): RunnerResult {
  const result: RunnerResult = { tests: [], failedFiles: [], errors: errors.map(errorText) };
  for (const m of modules) {
    const failed = m.errors();
    if (failed.length > 0) result.failedFiles.push({ file: m.moduleId, error: failed.map(errorText).join('\n') });
    for (const t of m.children.allTests()) {
      const r = t.result();
      const state = r.state === 'passed' || r.state === 'failed' ? r.state : 'skipped';
      const test: Reported = { file: m.moduleId, name: t.name, state };
      if (r.state === 'failed') test.error = r.errors.map(errorText).join('\n');
      result.tests.push(test);
    }
  }
  return result;
}

type VitestNode = typeof import('vitest/node');

async function loadVitest(): Promise<VitestNode> {
  let vn: VitestNode;
  try {
    vn = await import('vitest/node');
  } catch (e) {
    throw new RunnerError(`Vitest is the runner, but it cannot be loaded. Install vitest 5 or later, or give --runner=node: ${(e as Error).message}`);
  }
  const major = Number.parseInt(vn.version, 10);
  if (Number.isNaN(major) || major < 5) throw new RunnerError(`Vitest ${vn.version} is installed. The command needs Vitest 5 or later`);
  return vn;
}

async function createRun(vn: VitestNode, files: string[], cwd: string, reporter: Reporter): Promise<Vitest> {
  const own = { SIGINT: process.listeners('SIGINT'), SIGTERM: process.listeners('SIGTERM') };
  try {
    return await vn.createVitest({
      root: cwd,
      // include is relative to dir, and each path is a glob, so a name such as `(group)` is escaped. includeSource would add tests that are not laws.
      dir: cwd,
      include: files.map((f) => relative(cwd, f).replace(/[*?[\]{}()!+@]/g, String.raw`\$&`)),
      includeSource: [],
      watch: false,
      fileParallelism: false,
      sequence: { concurrent: false },
      reporters: [reporter],
    });
  } catch (e) {
    throw new RunnerError(`Vitest cannot start: ${(e as Error).stack ?? String(e)}`);
  } finally {
    // Vitest adds handlers that end the process with 130. The command handles the signals itself (ADR 0004 amendment 2).
    for (const name of ['SIGINT', 'SIGTERM'] as const) {
      for (const l of process.listeners(name)) if (!own[name].includes(l)) process.off(name, l);
    }
  }
}

/** Starts the run, and cancels it once `signal` stops it, until start() ends. */
async function startRun(vitest: Vitest, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return;
  const stopped = new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
  const started = vitest.start();
  let ended = false;
  const markEnded = () => {
    ended = true;
  };
  // This handler also keeps a later rejection of start() from ending the process after a stop.
  const end = started.then(markEnded, markEnded);
  await Promise.race([started, stopped]);
  // runFiles clears a cancel that comes before it schedules the run, so cancel again until start() ends.
  let cancel: Promise<void> | undefined;
  const clearCancel = () => {
    cancel = undefined;
  };
  while (signal.aborted && !ended) {
    // One cancel at a time: a cancel that waits for the run has already reached it.
    cancel ??= vitest.cancelCurrentRun('keyboard-input').then(clearCancel, clearCancel);
    let retry: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([cancel, end, new Promise<void>((r) => (retry = setTimeout(r, 100)))]);
    clearTimeout(retry);
  }
}

/** Runs the law files under Vitest and collects the reported tests. `signal` stops the run. */
export async function runVitest(files: string[], cwd: string, signal: AbortSignal): Promise<RunnerResult> {
  const vn = await loadVitest();
  let result: RunnerResult | undefined;
  const reporter: Reporter = {
    onTestRunEnd(modules, errors) {
      result = collect(modules, errors);
    },
  };
  const vitest = await createRun(vn, files, cwd, reporter);
  try {
    if (vitest.config.projects !== undefined && vitest.config.projects.length > 0) {
      throw new RunnerError('the Vitest configuration has projects. Version 0.1 of lexlegis does not support Vitest projects');
    }
    // Vitest's close() alone waits for a test that never ends, so cancel the run first.
    await startRun(vitest, signal);
  } catch (e) {
    if (e instanceof RunnerError) throw e;
    // The configuration excludes each law file. The decision names each file that reported nothing.
    if (e instanceof vn.TestsNotFoundError) result = { tests: [], failedFiles: [], errors: [] };
    else throw new RunnerError(`Vitest failed: ${(e as Error).stack ?? String(e)}`);
  } finally {
    await vitest.close();
  }
  if (signal.aborted) return result ?? { tests: [], failedFiles: [], errors: [] };
  if (!result) throw new RunnerError('Vitest ended without a test result');
  return result;
}

import { run } from 'node:test';
import type { TestEvent as StreamEvent } from 'node:test/reporters';
import { inspect } from 'node:util';
import type { Reported, RunnerResult } from './decide.ts';

// Drives node:test (ADR 0004): one run() for each law file, in its own process, one file at a time.

interface TestEvent {
  name: string;
  nesting: number;
  file?: string;
  skip?: boolean | string;
  todo?: boolean | string;
  details?: { type?: string; error?: { message?: string; failureType?: string; cause?: unknown } };
}

const errorText = (e: TestEvent['details']) => {
  const error = e?.error;
  if (!error) return '';
  const cause = error.cause;
  if (cause instanceof Error) return cause.stack ?? cause.message;
  if (cause === undefined) return error.message ?? '';
  // A test can throw any value, such as a plain object, which String() would show as [object Object].
  if (typeof cause === 'object' && cause !== null) return inspect(cause);
  return String(cause);
};

/** Runs the law files under node:test and collects the reported tests. `signal` stops the run. */
export async function runNode(files: string[], cwd: string, signal: AbortSignal): Promise<RunnerResult> {
  const result: RunnerResult = { tests: [], failedFiles: [], errors: [] };
  // One run() for each file, one after another, so every event of a call belongs to that file. The `file` of a
  // test event is where `test()` was called, which is the lawTest entry point, not the law file.
  for (const file of files) {
    if (signal.aborted) break;
    await runFile(file, cwd, signal, result);
  }
  return result;
}

/** What the command keeps of one file while its events arrive. */
interface FileState {
  /** The runner output of the file, which the command relays if the file failed. */
  output: string;
  failed: boolean;
}

async function runFile(file: string, cwd: string, signal: AbortSignal, result: RunnerResult): Promise<void> {
  const state: FileState = { output: '', failed: false };
  const stream = run({ files: [file], cwd, isolation: 'process', concurrency: 1, signal });
  for await (const event of stream) onEvent(event as StreamEvent, file, state, result);
  // After a stop, run() fails the file that was running. The command reports the stop itself.
  if (state.failed && !signal.aborted) result.failedFiles.push({ file, error: state.output });
}

function onEvent(event: StreamEvent, file: string, state: FileState, result: RunnerResult): void {
  if (event.type === 'test:stderr') {
    state.output += event.data.message;
  } else if (event.type === 'test:diagnostic' && event.data.file) {
    state.output += `${event.data.message}\n`;
    // An error after a test ended. When another test of the file failed, run() gives no result for the file, so only this shows it.
    if (event.data.message.includes('generated asynchronous activity after the test ended')) state.failed = true;
  } else if (event.type === 'test:pass' || event.type === 'test:fail') {
    onResult(event.type === 'test:fail', event.data as TestEvent, file, state, result);
  }
}

function onResult(fail: boolean, d: TestEvent, file: string, state: FileState, result: RunnerResult): void {
  if (d.details?.type === 'suite' || d.details?.error?.failureType === 'subtestsFailed') return;
  // run() reports a process that ended without its own result as the test of the file. run() names that test by
  // the path that it got, which is absolute here.
  if (d.nesting === 0 && d.name === d.file) {
    if (fail) state.failed = true;
    return;
  }
  let outcome: Reported['state'] = 'passed';
  if (fail) outcome = 'failed';
  else if (d.skip !== undefined || d.todo !== undefined) outcome = 'skipped';
  const test: Reported = { file, name: d.name, state: outcome };
  if (fail) test.error = errorText(d.details);
  result.tests.push(test);
}

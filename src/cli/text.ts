import { escape } from '../escape.ts';
import type { LawRecord } from '../record.ts';
import { failureBlock, failureBody, runs } from '../report.ts';
import type { Report } from '../types.ts';

// The text report of RP-5. It goes to standard output, with no colour.

const asReport = (r: LawRecord): Report => ({
  name: r.law,
  status: 'failed',
  ...(r.reason ? { reason: r.reason } : {}),
  ...(r.message !== undefined ? { message: r.message } : {}),
  seed: BigInt(r.seed ?? 0),
  runs: r.runs ?? 0,
  steps: r.steps ?? [],
});

export interface TextOptions {
  /** The `--runner` value that the developer gave, which the replay line repeats. */
  runner?: string;
  /** The time limit in seconds, if the command reached it (RP-13). */
  limit?: number;
}

/** Why a law did not run. A law that started and has no result was stopped. */
function causeOf(r: LawRecord, o: TextOptions): string {
  if (r.state !== 'started') return r.cause ?? '';
  if (o.limit !== undefined) return `the time limit of ${o.limit} seconds was reached before the law finished, or its test process ended earlier`;
  return 'the test process ended or the runner stopped the test before the law finished';
}

/** The block of one law. */
function block(r: LawRecord, o: TextOptions): string {
  if (r.state === 'passed') return `PASSED ${escape(r.law)}, seed ${r.seed}, ${runs(r.runs ?? 0)}`;
  if (r.state === 'failed') return failureBlock(asReport(r), o.runner);
  return didNotRun(r, o);
}

/** A `DID NOT RUN` block: the cause first, then a failure that the law found before it stopped. */
function didNotRun(r: LawRecord, o: TextOptions): string {
  const seed = r.seed === undefined ? '' : `, seed ${r.seed}`;
  const lines = [`DID NOT RUN ${escape(r.law)}${seed}`, ...escape(causeOf(r, o), true).split('\n').map((l) => `  ${l}`)];
  if (r.reason) {
    lines.push(`  failure before the stop (${r.reason}), ${runs(r.runs ?? 0)}`, ...failureBody(asReport(r), o.runner).map((l) => `    ${l}`));
  }
  return lines.join('\n');
}

/** The text report of the laws in the order given, and the summary line with the exit code. */
export function textReport(laws: LawRecord[], code: 0 | 1 | 2, o: TextOptions = {}): string {
  const blocks = laws.map((r) => block(r, o));
  const count = (state: string) => laws.filter((r) => r.state === state).length;
  const head = `${laws.length} ${laws.length === 1 ? 'law' : 'laws'}: ${count('passed')} passed, ${count('failed')} failed`;
  let summary = `${head}. Exit ${code}.`;
  if (code === 0) summary = `${head}. No failure was found. Exit 0.`;
  else if (code === 2) summary = `${head}, ${laws.length - count('passed') - count('failed')} did not run. Incomplete: other laws can be missing. Exit 2.`;
  return `${[...blocks, summary].join('\n\n')}\n`;
}

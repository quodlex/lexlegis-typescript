import { randomChooser, replayChooser } from './draw.ts';
import { ConfigurationError, HookError } from './errors.ts';
import type { Law } from './law.ts';
import { lawNameOf } from './name.ts';
import { Rng } from './prng.ts';
import { runOnce } from './run.ts';
import { same, shrink, type Failed } from './shrink.ts';
import type { Ctx, Failure, Outcome, Recorded, Report, ReportStep, Tally } from './types.ts';
import { callFactory, checkMembers, readLimit, readRejections } from './validate.ts';

export type { Report, ReportStep } from './types.ts';

/** The end of the message of a failure that did not repeat (RS-4). */
export const NO_REPEAT = 'the failure did not repeat, so these are the original steps';

export interface LawOptions {
  seed: bigint;
  /** The object of the registration call, if there was one. Later objects must have its class. */
  first?: Law;
  /** Under Vitest, returns `expect.getState().assertionCalls` (EX-9). */
  counter?: () => number;
}

/**
 * Runs the search of one law. The factory call here is the test start call (LA, "When the library validates"):
 * it is not a run. A configuration error or a hook failure is thrown.
 */
export async function runLaw(factory: () => unknown, opts: LawOptions): Promise<Report> {
  const seen = new WeakSet<Law>();
  if (opts.first) seen.add(opts.first);
  const probe = callFactory(factory, opts.first, seen);
  const cls = opts.first ?? probe;
  checkMembers(probe);
  const name = lawNameOf(probe);
  const runs = readLimit(probe, 'runs');
  const maxActions = readLimit(probe, 'maxActions');
  readRejections(probe);
  const seed = opts.seed;
  const rng = new Rng(seed);
  const ctx: Ctx = {
    name,
    factory: () => callFactory(factory, cls, seen),
    count: 0,
    tally: { actions: [], verified: 0 },
    earlier: null,
    maxActions,
    ...(opts.counter ? { counter: opts.counter } : {}),
  };

  const failed = (f: Failure, steps: ReportStep[]): Report => ({
    name, status: 'failed', reason: f.reason, message: f.message, seed, runs: ctx.count, steps,
  });

  for (let r = 0; r < runs; r++) {
    const o = await searchRun(ctx, rng, failed);
    if (o.failure) return settle(ctx, { ...o, failure: o.failure }, failed);
  }
  const vacuous = vacuity(ctx.tally);
  if (vacuous !== undefined) return failed({ reason: 'vacuous', message: vacuous }, []);
  return { name, status: 'passed', seed, runs: ctx.count };
}

type Fail = (f: Failure, steps: ReportStep[]) => Report;

/** One run of the search. */
async function searchRun(ctx: Ctx, rng: Rng, failed: Fail): Promise<Outcome> {
  try {
    return await runOnce(ctx, randomChooser(rng));
  } catch (e) {
    // HK-5: a run that failed and then had a hook failure keeps its failure.
    if (e instanceof HookError && e.run?.failure) e.found = failed(e.run.failure, e.run.steps);
    throw e;
  }
}

/** A hook failure or a configuration error in the repeat or in shrinking keeps the best failure so far (HK-5, RS-7). */
function stopped(e: unknown, found: Report): unknown {
  if (e instanceof HookError || e instanceof ConfigurationError) e.found = found;
  return e;
}

/** The report of a search run that failed: repeat it, then shrink it. */
async function settle(ctx: Ctx, o: Failed, failed: Fail): Promise<Report> {
  // A repeat and each candidate use the one run function (RS-7).
  const replay = (steps: Recorded[]) => runOnce(ctx, replayChooser(steps));
  // RS-4: repeat the original steps once.
  let repeat;
  try {
    repeat = await replay(o.taken);
  } catch (e) {
    throw stopped(e, failed(o.failure, o.steps));
  }
  if (!same(repeat.failure, o.failure)) {
    return failed({ ...o.failure, message: `${o.failure.message}; ${NO_REPEAT}` }, o.steps);
  }
  const { best, stop } = await shrink(replay, o.taken, { ...repeat, failure: repeat.failure });
  const report = failed(best.failure, best.steps);
  if (stop !== undefined) throw stopped(stop, report);
  return report;
}

/** The vacuous message after a search with no failure, or undefined if the law is not vacuous (EX-10, EX-11). */
export function vacuity(t: Tally): string | undefined {
  const lines: string[] = [];
  for (const a of t.actions) {
    if (a.accepted > 0) continue;
    if (a.available === 0) {
      lines.push(`action ${a.name}: never available. Check its condition and its choice functions.`);
    } else if (a.selected === 0) {
      lines.push(`action ${a.name}: never selected. Raise runs() or maxActions().`);
    } else {
      lines.push(`action ${a.name}: always rejected (${a.rejection}). Check its inputs, its condition and rejections().`);
    }
  }
  if (t.verified === 0) {
    lines.push('no check verified anything in any run. Call c.verify in check. A passing node:assert call is not a verification.');
  }
  if (lines.length === 0) return undefined;
  return ['no failure was found, but the search tested too little:', ...lines].join('\n');
}

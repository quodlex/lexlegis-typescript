import { target } from './draw.ts';
import type { Arg, Failure, Outcome, Recorded } from './types.ts';

// The shrinking passes of the replay and shrinking PRD (RS-5, RS-6). Their details fix what a seed gives, so a
// change needs a release note (ADR 0002 amendment). The shrinker does no input or output: it gets a run function.

/** At most this many candidate runs after the repeat (RS-9). */
export const LIMIT = 1000;

/** A run that failed. */
export type Failed = Outcome & { failure: Failure };

/** Runs recorded steps through the one run function, as a repeat or a candidate. It throws on a hook failure or a configuration error. */
export type Run = (steps: Recorded[]) => Promise<Outcome>;

export interface Shrunk {
  /** The last accepted candidate, or the repeat if none was accepted. */
  best: Failed;
  /** What a candidate threw (a hook failure or a configuration error). No further candidate ran (RS-7). */
  stop?: unknown;
}

/** The same failure: the same reason and, for `error`, the same error type. Messages can differ. */
export const same = (f: Failure | undefined, t: Failure): f is Failure =>
  f?.reason === t.reason && (t.reason !== 'error' || f.errType === t.errType);

/** How far a value is from its shrink target (ADR 0002 amendment). */
export function distance(a: Arg): bigint {
  switch (a.spec.kind) {
    case 'int': {
      const d = BigInt(a.v as number) - BigInt(target(a.spec));
      return d < 0n ? -d : d;
    }
    case 'bool':
      return a.v ? 1n : 0n;
    case 'string':
      return BigInt([...(a.v as string)].length);
    case 'choice':
      return BigInt(a.v as number);
  }
}

/** The sum of the distances of all values, as a bigint, because many large integers can pass 2^53. */
export const measure = (steps: Recorded[]): bigint => steps.reduce((m, s) => s.args.reduce((n, a) => n + distance(a), m), 0n);

const key = (steps: Recorded[]) => JSON.stringify(steps.map((s) => [s.a, ...s.args.map((a) => a.v)]));

const LIMIT_REACHED = new Error('lexlegis: internal: the shrink limit was reached');

/**
 * Shrinks the steps of a failure that repeated. `input` is the list of steps that the repeat ran from, and
 * `repeat` its result. A candidate is accepted only if it gives the same failure and is smaller.
 */
export async function shrink(run: Run, input: Recorded[], repeat: Failed): Promise<Shrunk> {
  const want = repeat.failure;
  const seen = new Set([key(input)]);
  let left = LIMIT;
  let best = repeat;

  /** Runs one candidate. An identical candidate does not run again, is not counted and is rejected (RS-8). */
  const attempt = async (cand: Recorded[]): Promise<boolean> => {
    const k = key(cand);
    if (seen.has(k)) return false;
    if (left === 0) throw LIMIT_REACHED;
    seen.add(k);
    left--;
    const o = await run(cand);
    if (!same(o.failure, want)) return false;
    const smaller = o.taken.length < best.taken.length || (o.taken.length === best.taken.length && measure(o.taken) < measure(best.taken));
    if (!smaller) return false;
    best = { ...o, failure: o.failure };
    return true;
  };

  /** The current steps with input `j` of step `s` set to `v`. */
  const withValue = (s: number, j: number, v: Arg['v']): Recorded[] =>
    best.taken.map((st, x) => (x !== s ? st : { a: st.a, args: st.args.map((a, y) => (y === j ? { spec: a.spec, v } : a)) }));

  // Pass 1: remove blocks of n, n/2, ... 1 steps. An accepted removal tries the same index again.
  const blocks = async () => {
    for (let k = best.taken.length; k >= 1; k = Math.floor(k / 2)) {
      for (let i = 0; i < best.taken.length; ) {
        const t = best.taken;
        if (!(await attempt([...t.slice(0, i), ...t.slice(i + k)]))) i += k;
      }
    }
  };

  /** Makes input `j` of step `s` smaller. Stops when an accepted candidate has fewer steps. */
  const value = async (s: number, j: number) => {
    const n = best.taken.length;
    const shorter = () => best.taken.length < n;
    const put = (v: Arg['v']) => attempt(withValue(s, j, v));
    const a = best.taken[s].args[j];
    switch (a.spec.kind) {
      case 'bool':
        if (a.v === true) await put(false);
        return;
      case 'string':
        return shrinkString(a.v as string, () => best.taken[s].args[j].v as string, put, shorter);
      default:
        return shrinkNumber(a, put, shorter);
    }
  };

  // Pass 2: each value in step order, then in declared input order. After fewer steps, the same place again.
  const values = async () => {
    for (let s = 0, j = 0; s < best.taken.length; ) {
      if (j >= best.taken[s].args.length) {
        s++;
        j = 0;
        continue;
      }
      const n = best.taken.length;
      await value(s, j);
      if (best.taken.length === n) j++;
    }
  };

  /** Lowers both integers by the same amount, halving it until a candidate is accepted. Returns whether one was. */
  const lower = async ([ps, pj]: Place, [qs, qj]: Place, A: Arg, B: Arg, sa: number): Promise<boolean> => {
    const da = distance(A);
    const db = distance(B);
    let d = da < db ? da : db;
    const move = (x: Arg) => Number(BigInt(x.v as number) - BigInt(sa) * d);
    while (d > 0n) {
      const cand = withValue(ps, pj, move(A)).map((st, x) =>
        x !== qs ? st : { a: st.a, args: st.args.map((y, m) => (m === qj ? { spec: y.spec, v: move(B) } : y)) },
      );
      if (await attempt(cand)) return true;
      d /= 2n;
    }
    return false;
  };

  /** Lowers one pair until it cannot. Returns true if an accepted candidate has fewer than `n` steps. */
  const pair = async (p: Place, q: Place, n: number): Promise<boolean> => {
    for (;;) {
      const A = best.taken[p[0]].args[p[1]];
      const B = best.taken[q[0]].args[q[1]];
      const sa = Math.sign((A.v as number) - target(A.spec as { min: number; max: number }));
      const sb = Math.sign((B.v as number) - target(B.spec as { min: number; max: number }));
      if (sa === 0 || sa !== sb) return false; // either at its target, or opposite sides
      if (!(await lower(p, q, A, B, sa))) return false;
      if (best.taken.length < n) return true;
    }
  };

  /** One sweep over all pairs of integers. Returns true if it must start again, after fewer steps. */
  const pairRound = async (): Promise<boolean> => {
    const n = best.taken.length;
    const ints = best.taken.flatMap((st, s) => st.args.flatMap((a, j) => (a.spec.kind === 'int' ? [[s, j] as const] : [])));
    for (let p = 0; p < ints.length; p++) {
      for (let q = p + 1; q < ints.length; q++) {
        if (await pair(ints[p], ints[q], n)) return true;
      }
    }
    return false;
  };

  // Pass 3: lower two integers by the same amount, each towards its own target. After fewer steps, start again.
  const pairs = async () => {
    for (let again = true; again; ) again = await pairRound();
  };

  try {
    // Rounds of the three passes, until one full round changes nothing.
    for (let before; before !== best; ) {
      before = best;
      await blocks();
      await values();
      await pairs();
    }
    return { best };
  } catch (e) {
    if (e === LIMIT_REACHED) return { best };
    return { best, stop: e };
  }
}

/** The step and input index of a value. */
type Place = readonly [number, number];

/** A candidate with the current value set to `v`. Returns whether it was accepted. */
type Put = (v: Arg['v']) => Promise<boolean>;

/** Makes a string smaller: first to '', then without blocks of code points, so a surrogate pair is never cut in half. */
async function shrinkString(start: string, current: () => string, put: Put, shorter: () => boolean): Promise<void> {
  if (start === '' || (await put(''))) return;
  for (let k = Math.floor([...start].length / 2); k >= 1; k = Math.floor(k / 2)) {
    for (let i = 0; ; ) {
      const cps = [...current()];
      if (i >= cps.length) break;
      if (!(await put([...cps.slice(0, i), ...cps.slice(i + k)].join('')))) i += k;
      else if (shorter()) return;
    }
  }
}

/** Moves an int towards its target, a choice towards position 0, on the side of the current value. */
async function shrinkNumber(a: Arg, put: Put, shorter: () => boolean): Promise<void> {
  const t = a.spec.kind === 'int' ? target(a.spec) : 0;
  const v = a.v as number;
  if (v === t) return;
  const at = (d: bigint) => Number(BigInt(t) + (v > t ? d : -d));
  if (await put(at(0n))) return;
  let lo = 0n;
  let hi = distance(a);
  while (hi - lo > 1n) {
    const mid = lo + (hi - lo) / 2n;
    if (await put(at(mid))) {
      if (shorter()) return;
      hi = mid;
    } else lo = mid;
  }
}

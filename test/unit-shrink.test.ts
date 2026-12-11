import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distance, LIMIT, measure, same, shrink, type Run } from '../src/shrink.ts';
import type { Arg, Failure, Recorded } from '../src/types.ts';

// The shrinker with a hand-written fake run function (RS-5 to RS-9).

const int = (v: number, min = 0, max = 1000): Arg => ({ spec: { kind: 'int', min, max }, v });
const bool = (v: boolean): Arg => ({ spec: { kind: 'bool' }, v });
const str = (v: string): Arg => ({ spec: { kind: 'string' }, v });
const choice = (v: number): Arg => ({ spec: { kind: 'choice', list: [] }, v });
const step = (...args: Arg[]): Recorded => ({ a: 0, args });
const CHECK: Failure = { reason: 'check', message: 'bad' };

/**
 * A fake run function. `fails` judges the steps that ran. `ran` gives the steps that ran from a candidate
 * (all of them by default). It notes each candidate.
 */
function fake(fails: (taken: Recorded[]) => boolean, ran: (steps: Recorded[]) => Recorded[] = (s) => s) {
  const calls: Recorded[][] = [];
  const run: Run = (steps) => {
    calls.push(steps);
    const taken = ran(steps);
    return Promise.resolve({ taken, steps: [], ...(fails(taken) ? { failure: { ...CHECK, message: `bad ${taken.length}` } } : {}) });
  };
  return { run, calls };
}

async function shrinkAll(input: Recorded[], fails: (taken: Recorded[]) => boolean, ran?: (steps: Recorded[]) => Recorded[]) {
  const f = fake(fails, ran);
  const r = await shrink(f.run, input, { taken: input, steps: [], failure: CHECK });
  return { ...r, calls: f.calls, values: r.best.taken.map((s) => s.args.map((a) => a.v)) };
}

const vals = (calls: Recorded[][]) => calls.map((c) => c.map((s) => s.args.map((a) => a.v)));

test('same: the reason, and the error type only for errors', () => {
  const err = (t: string[]): Failure => ({ reason: 'error', message: 'm', errType: JSON.stringify(t) });
  assert.equal(same(undefined, CHECK), false);
  assert.equal(same({ reason: 'check', message: 'other message' }, CHECK), true);
  assert.equal(same(err(['Error']), CHECK), false);
  assert.equal(same(CHECK, err(['Error'])), false);
  assert.equal(same(err(['RangeError']), err(['RangeError'])), true);
  assert.equal(same(err(['TypeError']), err(['RangeError'])), false);
  assert.equal(same(err(['Error', 'TypeError']), err(['Error', 'RangeError'])), false);
  assert.equal(same(err(['string']), err(['Error'])), false);
  // A check failure ignores the error type.
  assert.equal(same({ ...CHECK, errType: 'X' }, { ...CHECK, errType: 'Y' }), true);
});

test('distance and measure: bigint, so a sum of large integers keeps every digit', () => {
  assert.equal(distance(int(7)), 7n);
  assert.equal(distance(int(5, 3, 9)), 2n);
  assert.equal(distance(int(-4, -10, 10)), 4n);
  assert.equal(distance(int(-7, -10, -5)), 2n);
  assert.equal(distance(str('a😀b')), 3n);
  assert.deepEqual([distance(bool(true)), distance(bool(false)), distance(choice(4))], [1n, 0n, 4n]);
  const max = Number.MAX_SAFE_INTEGER;
  assert.equal(distance(int(-max, -max, max)), BigInt(max));
  assert.equal(measure([step(int(max, 0, max)), step(int(max, 0, max), int(max, 0, max))]), 3n * BigInt(max));
  assert.equal(measure([]), 0n);
});

test('block removal: sizes n, n/2 ... 1, from index 0, moving by k after a rejection', async () => {
  const input = [0, 1, 2, 3, 4].map((a) => ({ a, args: [] }));
  const r = await shrinkAll(input, (t) => t.length === 5);
  const removed = r.calls.map((c) => input.filter((s) => !c.includes(s)).map((s) => s.a));
  // Removing [4] at size 1 is the same candidate as at size 2, so it does not run again.
  assert.deepEqual(removed, [[0, 1, 2, 3, 4], [0, 1], [2, 3], [4], [0], [1], [2], [3]]);
  assert.equal(r.best.taken.length, 5);
});

test('block removal: an accepted removal tries the same index again, and a later round computes n again', async () => {
  // Fails while the step with a = 3 is there.
  const input = [0, 1, 2, 3, 4, 5].map((a) => ({ a, args: [] }));
  const r = await shrinkAll(input, (t) => t.some((s) => s.a === 3));
  assert.deepEqual(r.best.taken.map((s) => s.a), [3]);
  const kept = r.calls.map((c) => c.map((s) => s.a).join(''));
  // Size 6: '' rejected. Size 3: remove 012 (accepted), then index 0 again: remove 345, the same as '' (not run).
  // Size 1: remove 3 (rejected), 4 (accepted), then 5 at the same index (accepted). The next round has n = 1.
  assert.deepEqual(kept, ['', '345', '45', '35', '3']);
});

test('value pass: the 700 example tries 0, 350, 175, 87, 43, 21, 10, 5, 7, 8 and 9, and keeps 10', async () => {
  const r = await shrinkAll([step(int(700))], (t) => t.length === 1 && (t[0].args[0].v as number) >= 10);
  assert.deepEqual(vals(r.calls).slice(1).map((c) => c[0][0]), [0, 350, 175, 87, 43, 21, 10, 5, 7, 8, 9]);
  assert.deepEqual(r.values, [[10]]);
});

test('value pass: an int stays on its side of the target', async () => {
  const fails = (bad: (n: number) => boolean) => (t: Recorded[]) => t.length === 1 && bad(t[0].args[0].v as number);
  assert.deepEqual((await shrinkAll([step(int(-700, -1000, -5))], fails((n) => n <= -10))).values, [[-10]]);
  const both = fails((n) => n >= 5 || n <= -5);
  assert.deepEqual((await shrinkAll([step(int(-73, -100, 100))], both)).values, [[-5]]);
  assert.deepEqual((await shrinkAll([step(int(60, -100, 100))], both)).values, [[5]]);
  // Target 10 for Gen.int(10, 20).
  assert.deepEqual((await shrinkAll([step(int(20, 10, 20))], fails((n) => n >= 13))).values, [[13]]);
});

test('value pass: false, the empty string and position 0, then code point blocks', async () => {
  const all = await shrinkAll([step(bool(true), str('abc'), choice(3))], (t) => t.length === 1);
  assert.deepEqual(all.values, [[false, '', 0]]);
  const smile = await shrinkAll([step(str('ab😀cd😀e'))], (t) => t.length === 1 && (t[0].args[0].v as string).includes('😀'));
  assert.deepEqual(smile.values, [['😀']]);
  for (const c of smile.calls) assert.ok((c[0]?.args[0].v as string | undefined)?.isWellFormed() ?? true);
  // Sizes n/2 ... 1 of the starting length, each from index 0.
  const order = await shrinkAll([step(str('abcd'))], (t) => t.length === 1 && (t[0].args[0].v as string).includes('d'));
  assert.deepEqual(vals(order.calls).slice(1).map((c) => c[0][0]), ['', 'cd', 'd']);
  const choices = await shrinkAll([step(choice(9))], (t) => t.length === 1 && (t[0].args[0].v as number) >= 4);
  assert.deepEqual(choices.values, [[4]]);
});

test('value pass: one value at a time, steps first to last and inputs in order', async () => {
  const r = await shrinkAll([step(bool(true), bool(true)), step(bool(true))], (t) => t.length === 2);
  assert.deepEqual(vals(r.calls).slice(3, 6), [
    [[false, true], [true]],
    [[false, false], [true]],
    [[false, false], [false]],
  ]);
});

test('value pass: after fewer steps it starts again at the same step and input index', async () => {
  // Step 2 runs only while the value of step 1 is 3 or more, and nothing runs without both steps in the list.
  // The law fails while the value of step 1 is 1 or more.
  const ran = (steps: Recorded[]) => (steps.length < 2 ? [] : steps.filter((_, i) => i === 0 || (steps[0].args[0].v as number) >= 3));
  const r = await shrinkAll([step(int(9)), step(int(7))], (t) => t.length > 0 && (t[0].args[0].v as number) >= 1, ran);
  // 9 bisects to 4, then 2 skips step 2 (accepted, fewer steps). The pass starts again at value 2 of the new list.
  assert.deepEqual(vals(r.calls).slice(3, 7), [[[0], [7]], [[4], [7]], [[2], [7]], [[0]]]);
  assert.deepEqual(r.values, [[2]]);
});

test('pair pass: lowers two integers together, in pair order, skipping opposite sides', async () => {
  const diff5 = (t: Recorded[]) => t.length === 2 && (t[0].args[0].v as number) - (t[1].args[0].v as number) === 5;
  assert.deepEqual((await shrinkAll([step(int(37)), step(int(32))], diff5)).values, [[5], [0]]);
  // Opposite sides of the target: the pair is skipped, so no candidate moves both.
  const opposite = await shrinkAll([step(int(3, -10, 10)), step(int(-2, -10, 10))], (t) => t.length === 2 && t[0].args[0].v !== 0 && t[1].args[0].v !== 0);
  assert.deepEqual(opposite.values, [[1], [-1]]);
  assert.ok(!vals(opposite.calls).some((c) => c.length === 2 && c[0][0] === 0 && c[1][0] === 0));
  // Pair order (1,2), (1,3), (2,3): with d halving after a rejection.
  const three = await shrinkAll([step(int(4), int(4), int(4))], (t) => t.length === 1 && new Set(t[0].args.map((a) => a.v)).size === 1 && t[0].args[0].v !== 0);
  const pairs = vals(three.calls).filter((c) => c.length === 1).map((c) => c[0]).filter((v) => v.filter((x) => x !== 4).length === 2);
  assert.deepEqual(pairs.slice(0, 4), [[0, 0, 4], [2, 2, 4], [3, 3, 4], [0, 4, 0]]);
});

test('identical candidates do not run again and do not count', async () => {
  // Two equal steps: removing either one gives the same candidate.
  const r = await shrinkAll([{ a: 0, args: [] }, { a: 0, args: [] }], (t) => t.length === 2);
  assert.deepEqual(r.calls.map((c) => c.length), [0, 1]);
});

test('at most 1000 candidates, then the best so far', async () => {
  const input = Array.from({ length: 1500 }, (_, i) => step(int(i + 1)));
  const r = await shrinkAll(input, (t) => t.length === 1500);
  assert.equal(r.calls.length, LIMIT);
  assert.equal(r.best.taken, input);
  assert.equal(r.stop, undefined);
});

test('a candidate that throws stops shrinking and keeps the best so far', async () => {
  const boom = new Error('hook');
  let n = 0;
  const run: Run = (steps) => {
    if (++n === 3) throw boom;
    return Promise.resolve({ taken: steps, steps: [], ...(steps.length >= 2 ? { failure: CHECK } : {}) });
  };
  const input = [0, 1, 2, 3].map((a) => ({ a, args: [] }));
  const r = await shrink(run, input, { taken: input, steps: [], failure: CHECK });
  assert.equal(r.stop, boom);
  assert.deepEqual(r.best.taken.map((s) => s.a), [2, 3]); // the second candidate was accepted
  assert.equal(n, 3);
});

test('the full safe range: each tried value is a safe integer in the range, never -0', async () => {
  const min = Number.MIN_SAFE_INTEGER;
  const max = Number.MAX_SAFE_INTEGER;
  const r = await shrinkAll([step(int(min, min, max)), step(int(max, min, max))], (t) => t.length === 2 && (t[1].args[0].v as number) > 12345);
  for (const c of r.calls) for (const s of c) for (const a of s.args) {
    assert.ok(Number.isSafeInteger(a.v), String(a.v));
    assert.ok((a.v as number) >= min, String(a.v));
    assert.ok((a.v as number) <= max, String(a.v));
    assert.ok(!Object.is(a.v, -0), String(a.v));
  }
  assert.deepEqual(r.values, [[0], [12346]]);
});

test('zero steps: no candidate runs', async () => {
  const r = await shrinkAll([], () => true);
  assert.deepEqual(r.calls, []);
});

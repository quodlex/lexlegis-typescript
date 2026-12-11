import assert from 'node:assert/strict';
import { test } from 'node:test';
import { draw, randomChooser, replayChooser, target } from '../src/draw.ts';
import { Gen } from '../src/gen.ts';
import { action } from '../src/law.ts';
import { Rng } from '../src/prng.ts';
import type { Arg, Candidate, Recorded } from '../src/types.ts';

const ODD = ['é', 'ß', '€', '😀', '\n', '\t', '\0', ' '];
const N = 4000;
const values = (rng: Rng, spec: ReturnType<typeof Gen.int>['spec'], n = N) =>
  Array.from({ length: n }, () => draw(rng, spec, undefined).v);

test('target: zero, or the bound nearest to zero', () => {
  assert.equal(target({ min: -5, max: 5 }), 0);
  assert.equal(target({ min: 3, max: 9 }), 3);
  assert.equal(target({ min: -9, max: -3 }), -3);
  assert.equal(target({ min: 0, max: 0 }), 0);
  assert.equal(target({ min: 0, max: 4 }), 0);
  assert.equal(target({ min: -4, max: 0 }), 0);
});

test('draw int: stays in range, covers it, and favors the special values about 1 in 5', () => {
  const v = values(new Rng(1n), Gen.int(100, 110).spec) as number[];
  assert.ok(v.every((x) => Number.isInteger(x) && x >= 100 && x <= 110));
  assert.ok(new Set(v).size >= 9, 'covers the range');

  const wide = values(new Rng(2n), Gen.int(0, 1000).spec) as number[];
  const edge = wide.filter((x) => x === 0 || x === 1000).length / N;
  assert.ok(edge > 0.15, `edge share ${edge}`);
  assert.ok(edge < 0.25, `edge share ${edge}`);

  const sym = values(new Rng(3n), Gen.int(-10, 200).spec) as number[];
  for (const s of [-10, 0, 200]) {
    const share = sym.filter((x) => x === s).length / N;
    assert.ok(share > 0.04, `special ${s} share ${share}`);
    assert.ok(share < 0.1, `special ${s} share ${share}`);
  }
});

test('draw int: zero is special only when the range contains it', () => {
  for (const [min, max] of [[5, 10], [-10, -5]] as const) {
    const v = values(new Rng(4n), Gen.int(min, max).spec) as number[];
    assert.ok(v.every((x) => x >= min && x <= max), `${min}..${max}`);
    assert.ok(!v.includes(0));
  }
  const lo = values(new Rng(5n), Gen.int(-1000, 0).spec) as number[];
  assert.ok(lo.filter((x) => x === 0).length / N > 0.07, 'max is zero, so zero is also a bound');
  const hi = values(new Rng(6n), Gen.int(0, 1000).spec) as number[];
  assert.ok(hi.filter((x) => x === 0).length / N > 0.07);
  // A single-value range always gives that value.
  assert.ok((values(new Rng(7n), Gen.int(5, 5).spec, 50) as number[]).every((x) => x === 5));
});

test('draw int: never exceeds the range, even a very wide one', () => {
  const v = values(new Rng(8n), Gen.int(-(2 ** 53) + 1, 2 ** 53 - 1).spec, 2000) as number[];
  assert.ok(v.every((x) => Number.isSafeInteger(x)));
});

test('draw bool: both values, in a fixed order for a fixed seed', () => {
  const rng = new Rng(1n);
  const seq = Array.from({ length: 12 }, () => (draw(rng, Gen.bool().spec, undefined).v ? 1 : 0)).join('');
  assert.equal(seq, '110110110010');
});

test('draw int and string: fixed values for a fixed seed', () => {
  const i = new Rng(1n);
  assert.deepEqual(
    Array.from({ length: 8 }, () => draw(i, Gen.int(-10, 200).spec, undefined).v),
    [200, 0, 175, -10, 200, -4, 54, 106],
  );
  const s = new Rng(1n);
  assert.deepEqual(
    Array.from({ length: 4 }, () => draw(s, Gen.string().spec, undefined).v),
    ['', 'gHaßé{ujq\\n$&?dk\t(YR0s8rdX_#Cz(', '%<9#|i[=3F)é€H>aAfP=', 'MRG #A (:4*"^'],
  );
});

test('draw string: 0 to 32 characters, empty about 1 in 5, printable ASCII with some special characters', () => {
  const v = values(new Rng(9n), Gen.string().spec) as string[];
  const empty = v.filter((s) => s === '').length / N;
  assert.ok(empty > 0.15, `empty share ${empty}`);
  assert.ok(empty < 0.25, `empty share ${empty}`);
  let chars = 0;
  let odd = 0;
  let longest = 0;
  const seen = new Set<string>();
  for (const s of v) {
    const cps = [...s];
    longest = Math.max(longest, cps.length);
    for (const ch of cps) {
      chars++;
      if (ODD.includes(ch)) {
        odd++;
        seen.add(ch);
      } else {
        const code = ch.charCodeAt(0);
        assert.ok(ch.length === 1, `unexpected character ${JSON.stringify(ch)}`);
        assert.ok(code >= 32, `unexpected character ${JSON.stringify(ch)}`);
        assert.ok(code <= 126, `unexpected character ${JSON.stringify(ch)}`);
      }
    }
  }
  assert.equal(longest, 32);
  assert.equal(seen.size, ODD.length, 'every special character appears');
  // Printable ASCII includes the space, so a space can also come from the plain range.
  assert.ok(odd / chars > 0.06, `odd share ${odd / chars}`);
  assert.ok(odd / chars < 0.15, `odd share ${odd / chars}`);
  // The shortest non-empty string has one character.
  assert.ok(v.some((s) => [...s].length === 1));
});

test('draw choice: an index inside the list', () => {
  const rng = new Rng(10n);
  const v = Array.from({ length: 300 }, () => draw(rng, Gen.choice([1, 2, 3]).spec, [1, 2, 3]).v as number);
  assert.ok(v.every((x) => Number.isInteger(x) && x >= 0 && x < 3));
  assert.equal(new Set(v).size, 3);
});

test('randomChooser: picks an available action and draws its inputs in order', () => {
  const actions = [
    action('a', {}, () => {}),
    action('b', { n: Gen.int(1, 1), s: Gen.string(), c: Gen.choice([10, 20]) }, () => {}),
  ];
  const avail: Candidate[] = [{ index: 1, lists: [undefined, undefined, [10, 20]] }];
  const p = randomChooser(new Rng(3n))(avail, actions);
  assert.ok(p);
  assert.equal(p.pick, 0);
  assert.equal(p.args.length, 3);
  assert.deepEqual(p.args.map((a) => a.spec.kind), ['int', 'string', 'choice']);
  assert.equal(p.args[0].v, 1);
  assert.ok((p.args[2].v as number) < 2);

  const both: Candidate[] = [{ index: 0, lists: [] }, { index: 1, lists: [undefined, undefined, [10, 20]] }];
  const picks = new Set<number>();
  const choose = randomChooser(new Rng(4n));
  for (let i = 0; i < 50; i++) {
    const q = choose(both, actions);
    assert.ok(q);
    picks.add(q.pick);
  }
  assert.deepEqual([...picks].sort(), [0, 1]);
});

const intArg = (v: number): Arg => ({ spec: { kind: 'int', min: 0, max: 100 }, v });
const choiceArg = (v: number): Arg => ({ spec: { kind: 'choice', list: [] }, v });

test('replayChooser: replays steps in order, then ends', () => {
  const steps: Recorded[] = [{ a: 0, args: [intArg(1)] }, { a: 1, args: [] }];
  const avail: Candidate[] = [{ index: 0, lists: [undefined] }, { index: 1, lists: [] }];
  const next = replayChooser(steps);
  assert.deepEqual(next(avail, []), { pick: 0, args: [intArg(1)] });
  assert.deepEqual(next(avail, []), { pick: 1, args: [] });
  assert.equal(next(avail, []), null);
  assert.equal(next(avail, []), null);
});

test('replayChooser: skips a step whose action is not available', () => {
  const steps: Recorded[] = [{ a: 0, args: [] }, { a: 1, args: [] }];
  const next = replayChooser(steps);
  assert.deepEqual(next([{ index: 1, lists: [] }], []), { pick: 0, args: [] });
  assert.equal(next([{ index: 1, lists: [] }], []), null);
});

test('replayChooser: skips a step whose choice is out of range, keeps one that fits', () => {
  const list = [undefined, ['x', 'y', 'z']];
  const fits: Recorded = { a: 0, args: [intArg(5), choiceArg(2)] };
  const atEnd: Recorded = { a: 0, args: [intArg(5), choiceArg(3)] };
  const first: Recorded = { a: 0, args: [intArg(5), choiceArg(0)] };
  const avail: Candidate[] = [{ index: 0, lists: list }];
  assert.deepEqual(replayChooser([atEnd, fits])(avail, []), { pick: 0, args: fits.args });
  assert.deepEqual(replayChooser([fits])(avail, []), { pick: 0, args: fits.args });
  assert.deepEqual(replayChooser([first])(avail, []), { pick: 0, args: first.args });
  assert.equal(replayChooser([atEnd])(avail, []), null);
  // A step with only a non-choice argument is never skipped for its value.
  const plain: Recorded = { a: 0, args: [intArg(500)] };
  assert.deepEqual(replayChooser([plain])([{ index: 0, lists: [undefined] }], []), { pick: 0, args: plain.args });
});

test('draw int: the full safe range gives negative and positive values, and no value is -0 (EX-1)', () => {
  const v = values(new Rng(11n), Gen.int(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER).spec, 500) as number[];
  assert.ok(v.every((x) => Number.isSafeInteger(x)));
  assert.ok(v.some((x) => x < -1e15));
  assert.ok(v.some((x) => x > 1e15));
  assert.ok(v.includes(Number.MIN_SAFE_INTEGER));
  assert.ok(v.includes(0));
  assert.ok(v.includes(Number.MAX_SAFE_INTEGER));
  for (const spec of [Gen.int(-0, 0).spec, Gen.int(-5, 0).spec, Gen.int(-0, 5).spec]) {
    assert.ok((values(new Rng(12n), spec, 500) as number[]).every((x) => !Object.is(x, -0)));
  }
});

test('draw string: well formed, at most 32 code points, with NUL and a character outside the Basic Multilingual Plane (EX-1, ADR 0002)', () => {
  const v = values(new Rng(13n), Gen.string().spec) as string[];
  assert.ok(v.every((s) => s.isWellFormed() && [...s].length <= 32));
  assert.ok(v.some((s) => s.includes('\0')));
  assert.ok(v.some((s) => [...s].some((ch) => (ch.codePointAt(0) ?? 0) > 0xffff)));
});

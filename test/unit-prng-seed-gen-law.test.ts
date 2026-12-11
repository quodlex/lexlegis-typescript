import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigurationError } from '../src/errors.ts';
import { Gen, genText, InputGen } from '../src/gen.ts';
import { C, Law } from '../src/law.ts';
import { Rng } from '../src/prng.ts';
import { parseSeed, readSeed } from '../src/seed.ts';

const MAX = 9223372036854775807n;

test('Rng: fixed outputs for fixed seeds (splitmix64)', () => {
  const take = (seed: bigint) => {
    const r = new Rng(seed);
    return [r.next(), r.next(), r.next()];
  };
  assert.deepEqual(take(0n), [16294208416658607535n, 7960286522194355700n, 487617019471545679n]);
  assert.deepEqual(take(1n), [10451216379200822465n, 13757245211066428519n, 17911839290282890590n]);
  assert.deepEqual(take(12345n), [2454886589211414944n, 3778200017661327597n, 2205171434679333405n]);
  assert.deepEqual(take(MAX), [3055647633038352039n, 17441316833444690247n, 17011665146503905680n]);
});

test('Rng: below and int map to fixed values', () => {
  const r = new Rng(7n);
  assert.deepEqual([r.below(10n), r.below(10n), r.below(1000n), r.below(3n)], [7n, 4n, 346n, 0n]);
  const q = new Rng(7n);
  assert.equal(q.int(10), 7);
});

test('Rng.below rejects values at or above the largest multiple of n (no modulo bias)', () => {
  class Scripted extends Rng {
    queue: bigint[];
    constructor(queue: bigint[]) {
      super(0n);
      this.queue = queue;
    }
    override next() {
      return this.queue.shift() ?? assert.fail('the script ran out of values');
    }
  }
  // For n = 3 the limit is 2^64 - 1, so 2^64 - 1 itself is rejected and the next value is used.
  assert.equal(new Scripted([(1n << 64n) - 1n, 5n]).below(3n), 2n);
  // Just under the limit is accepted.
  assert.equal(new Scripted([(1n << 64n) - 2n, 5n]).below(3n), ((1n << 64n) - 2n) % 3n);
});

test('parseSeed: digits from 0 to 2^63-1, leading zeros valid (RS-2)', () => {
  assert.equal(parseSeed('0'), 0n);
  assert.equal(parseSeed('9223372036854775807'), MAX);
  assert.equal(parseSeed('007'), 7n);
  const bad = ['', '-1', '+5', '-0', '1.5', '1e3', '0x10', '1_000', ' 5', '5 ', '\u0665', '9223372036854775808', '12abc', 'abc12'];
  for (const value of bad) {
    assert.throws(
      () => parseSeed(value),
      (e: unknown) => {
        assert.ok(e instanceof ConfigurationError, value);
        assert.equal(e.message, `lexlegis: configuration error: LEXLEGIS_SEED is ${JSON.stringify(value)}, want ASCII digits only, a whole number from 0 to 9223372036854775807`);
        return true;
      },
      value,
    );
  }
});

test('readSeed: the variable when it is set, also when empty, or else the fresh value limited to 63 bits', () => {
  const fresh = () => (1n << 64n) - 1n;
  assert.equal(readSeed({}, fresh), MAX);
  assert.equal(readSeed({ LEXLEGIS_SEED: undefined }, () => 5n), 5n);
  assert.equal(readSeed({ LEXLEGIS_SEED: '42' }, fresh), 42n);
  assert.throws(() => readSeed({ LEXLEGIS_SEED: '' }, fresh), ConfigurationError);
});

const configError = (message: string) => (e: unknown) => e instanceof ConfigurationError && e.message === `lexlegis: configuration error: ${message}`;

test('Gen.int: a configuration error that names both arguments (LA-3)', () => {
  const table: [unknown, unknown, string][] = [
    [1, 0, '1, 0'],
    [Number.NaN, 5, 'NaN, 5'],
    [0, Infinity, '0, Infinity'],
    [0, 2 ** 53, '0, 9007199254740992'],
    [-(2 ** 53), 0, '-9007199254740992, 0'],
    [0.5, 2, '0.5, 2'],
    ['1', 2, '"1", 2'],
    [1n, 2, '1n, 2'],
    [200, -10, '200, -10'],
  ];
  for (const [a, b, shown] of table) {
    assert.throws(() => Gen.int(a as number, b as number), configError(`Gen.int(${shown}) needs two safe integers with min <= max`), shown);
  }
  assert.deepEqual(Gen.int(5, 5).spec, { kind: 'int', min: 5, max: 5 });
  assert.deepEqual(Gen.int(-3, 7).spec, { kind: 'int', min: -3, max: 7 });
  assert.equal(Gen.int(-(2 ** 53) + 1, 2 ** 53 - 1).spec.kind, 'int');
  // -0 becomes 0, so no draw gives -0.
  const z = Gen.int(-0, -0).spec as { min: number; max: number };
  assert.ok(Object.is(z.min, 0));
  assert.ok(Object.is(z.max, 0));
});

test('Gen.bool, Gen.string and Gen.choice describe themselves, and only Gen creates a generator', () => {
  assert.deepEqual(Gen.bool().spec, { kind: 'bool' });
  assert.deepEqual(Gen.string().spec, { kind: 'string' });
  assert.deepEqual(Gen.choice([1, 2]).spec, { kind: 'choice', list: [1, 2] });
  const fn = () => [] as number[];
  assert.equal((Gen.choice(fn).spec as { list: unknown }).list, fn); // an empty computed list is allowed
  assert.ok(InputGen.is(Gen.bool()));
  assert.ok(!InputGen.is({ spec: { kind: 'bool' } }));
  assert.ok(!InputGen.is(null));
});

test('Gen.choice: copies a fixed list, refuses an empty list and a value that is not an array or a function (LA-3)', () => {
  const list = [{ a: 1 }, undefined, null];
  const g = Gen.choice(list);
  list.push({ a: 2 });
  const kept = (g.spec as { list: readonly unknown[] }).list;
  assert.equal(kept.length, 3);
  assert.equal(kept[0], list[0]); // shallow
  assert.throws(() => Gen.choice([]), configError('Gen.choice([]) needs at least one value'));
  assert.throws(() => Gen.choice(new Set([1]) as never), configError('Gen.choice(an object (Set)) needs an array or a function that returns an array'));
  assert.throws(() => Gen.choice('ab' as never), configError('Gen.choice("ab") needs an array or a function that returns an array'));
});

test('genText: the text of each generator kind', () => {
  assert.equal(genText(Gen.int(-1, 2).spec), 'Gen.int(-1, 2)');
  assert.equal(genText(Gen.bool().spec), 'Gen.bool()');
  assert.equal(genText(Gen.string().spec), 'Gen.string()');
  assert.equal(genText(Gen.choice([1, 2, 3]).spec), 'Gen.choice(3 values)');
  assert.equal(genText(Gen.choice(() => []).spec), 'Gen.choice(function)');
});

test('C.verify records the first failure only, counts every verification and refuses a value that is not a boolean', () => {
  const c = new C();
  assert.deepEqual([c.count, c.failed], [0, undefined]);
  c.verify(true, 'fine');
  assert.deepEqual([c.count, c.failed], [1, undefined]);
  c.verify(false, 'first');
  c.verify(false, 'second');
  c.verify(true, 'third');
  assert.deepEqual([c.count, c.failed], [4, 'first']);
  const why = 'c.verify needs true or false as its first argument, got a promise. A promise here often means a missing await';
  assert.throws(() => c.verify(Promise.resolve(true) as never, 'x'), configError(why));
  assert.throws(() => c.verify(1 as never, 'x'), configError(why)); // the first wrong call is kept
  assert.equal(c.wrong?.what, why);
  c.closed = true;
  c.verify(false, 'late');
  assert.deepEqual([c.count, c.failed], [4, 'first']);
});

test('C.verify(false) without a text message still records a failure', () => {
  const none = new C();
  (none.verify as (ok: boolean) => void)(false);
  assert.equal(none.failed, 'check failed');
  const num = new C();
  num.verify(false, 42 as never);
  assert.equal(num.failed, '42');
  const empty = new C();
  empty.verify(false, '');
  assert.equal(empty.failed, 'check failed'); // as for an AssertionError with an empty message
});

test('Law defaults', () => {
  class DefaultsLaw extends Law {
    given() {}
    actions() { return []; }
    check() {}
  }
  const l = new DefaultsLaw();
  assert.deepEqual(l.rejections(), []);
  assert.equal(l.runs(), 500);
  assert.equal(l.maxActions(), 20);
  assert.equal(l.beforeRun(), undefined);
  assert.equal(l.afterRun(), undefined);
});

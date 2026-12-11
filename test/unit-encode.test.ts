import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encode } from '../src/encode.ts';

test('encode: the RP-6 mapping', () => {
  class Point {
    x = 1;
  }
  const noProto = Object.assign(Object.create(null) as object, { a: 1 });
  const table: [unknown, string][] = [
    [null, 'null'],
    [true, 'true'],
    [false, 'false'],
    ['<a&b>', '"<a&b>"'],
    ['', '""'],
    ['a\u001bb', '"a\\u001bb"'],
    ['x\ud800', '"x\\ud800"'],
    [7, '7'],
    [-0, '0'],
    [1.5, '1.5'],
    [2n ** 63n - 1n, '9223372036854775807'],
    [-(2n ** 70n), '-1180591620717411303424'],
    [undefined, '"undefined"'],
    [Number.NaN, '"NaN"'],
    [Infinity, '"Infinity"'],
    [-Infinity, '"-Infinity"'],
    [[1, [2, 'x']], '[1,[2,"x"]]'],
    [[], '[]'],
    [{ b: 1, a: [true] }, '{"b":1,"a":[true]}'],
    [{ 2: 'two', b: 'b' }, '{"2":"two","b":"b"}'],
    [noProto, '{"a":1}'],
    [new Date(0), '"[object Date]"'],
    [new Map([[1, 2]]), '"[object Map]"'],
    [new Point(), '"[object Point]"'],
    [() => 1, '"[function]"'],
    [Symbol('s'), '"[symbol]"'],
    [{ f: () => 1, u: undefined }, '{"f":"[function]","u":"undefined"}'],
  ];
  for (const [value, want] of table) assert.equal(encode(value), want, String(want));
});

test('encode: a cycle, and nesting deeper than 10 levels', () => {
  const cyclic: Record<string, unknown> = { name: 'c' };
  cyclic.self = cyclic;
  assert.equal(encode(cyclic), '{"name":"c","self":"[cycle]"}');
  // The same object twice, side by side, is not a cycle.
  const shared = { n: 1 };
  assert.equal(encode([shared, shared]), '[{"n":1},{"n":1}]');

  const nest = (levels: number): unknown => {
    let v: unknown = 'end';
    for (let i = 0; i < levels; i++) v = [v];
    return v;
  };
  assert.equal(encode(nest(10)), `${'['.repeat(10)}"end"${']'.repeat(10)}`);
  assert.equal(encode(nest(11)), `${'['.repeat(10)}"[deep]"${']'.repeat(10)}`);
});

test('encode: a value whose encoding throws is unreadable, and no toJSON or toString runs', () => {
  const calls: string[] = [];
  const getter = Object.defineProperty({ ok: 1 }, 'boom', {
    enumerable: true,
    get() {
      throw new Error('no');
    },
  });
  assert.equal(encode(getter), '{"ok":1,"boom":"[unreadable]"}');
  const proxy = new Proxy({}, { getPrototypeOf() { throw new Error('no'); } });
  assert.equal(encode(proxy), '"[unreadable]"');
  const tricky = {
    toJSON() { calls.push('toJSON'); return 1; },
    toString() { calls.push('toString'); return 'x'; },
  };
  assert.equal(encode(tricky), '{"toJSON":"[function]","toString":"[function]"}');
  assert.deepEqual(calls, []);
});

test('encode: the result is valid JSON', () => {
  for (const v of ['a\u202e\ud800\u0000', { 'k"\n': [null, 1e21, -5e-7] }]) assert.doesNotThrow(() => JSON.parse(encode(v)));
});

test('encode: an array shows its first 100 entries and a count of the rest', () => {
  const expected = `[${Array.from({ length: 100 }, (_, i) => i).join(',')},"[2 more]"]`;
  assert.equal(encode(Array.from({ length: 102 }, (_, i) => i)), expected);
  assert.equal(encode(Array.from({ length: 100 }, () => 0)), `[${Array(100).fill(0).join(',')}]`);
  // A sparse array of 2^31 entries does not hang.
  assert.equal(encode(new Array(2 ** 31)), `[${Array(100).fill('"undefined"').join(',')},"[2147483548 more]"]`);
});

test('encode: an object shows its first 100 keys, and a large value stops at 10000 entries', () => {
  const big = Object.fromEntries(Array.from({ length: 102 }, (_, i) => [`k${i}`, i]));
  const keys = Array.from({ length: 100 }, (_, i) => `"k${i}":${i}`).join(',');
  assert.equal(encode(big), `{${keys},"[more]":"[2 more]"}`);
  // One array shared 100 times on each of 10 levels would be 100^10 entries.
  let shared: unknown = 1;
  for (let i = 0; i < 10; i++) shared = Array(100).fill(shared);
  const out = encode(shared);
  assert.ok(out.length < 200_000, `length ${out.length}`);
  // Once the budget is used, each later entry, at any depth, is the string "[more]".
  assert.ok(out.endsWith(',"[more]","[more]"]'), out.slice(-60));
  assert.doesNotThrow(() => JSON.parse(out));
});

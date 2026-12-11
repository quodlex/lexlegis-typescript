import assert from 'node:assert/strict';
import { AssertionError } from 'node:assert';
import { test } from 'node:test';
import vm from 'node:vm';
import { ConfigurationError } from '../src/errors.ts';
import { assertionMessage, causeLines, describeThrown, errorType, isAssertionError, show } from '../src/thrown.ts';

class InvalidAmount extends Error {}

test('describeThrown: the message forms of EX-7', () => {
  const nameless = new (class extends Error {})('n');
  const table: [unknown, string][] = [
    [new Error('boom'), 'Error: boom'],
    [new InvalidAmount('too much'), 'InvalidAmount: too much'],
    [new RangeError('r'), 'RangeError: r'],
    [nameless, 'Error: n'],
    ['boom', 'string: boom'],
    [null, 'object: null'],
    [undefined, 'undefined: undefined'],
    [5, 'number: 5'],
    [Object.create(null), 'object: (value cannot be shown)'],
    [{ toString() { throw new Error('no'); } }, 'object: (value cannot be shown)'],
  ];
  const getterThrows = new Error('x');
  Object.defineProperty(getterThrows, 'message', { get() { throw new Error('no'); } });
  table.push([getterThrows, 'object: (value cannot be shown)']);
  for (const [v, want] of table) assert.equal(describeThrown(v), want);
});

test('isAssertionError: any object whose name is AssertionError (ADR 0003 amendment)', () => {
  assert.ok(isAssertionError(new AssertionError({ message: 'm' })));
  assert.ok(isAssertionError({ name: 'AssertionError', message: 'x' }));
  assert.ok(!isAssertionError(new Error('x')));
  assert.ok(!isAssertionError('AssertionError'));
  assert.ok(!isAssertionError(null));
  const throwing = {};
  Object.defineProperty(throwing, 'name', { get() { throw new Error('no'); } });
  assert.ok(!isAssertionError(throwing));
});

test('assertionMessage: the message, or check failed when it is empty', () => {
  assert.equal(assertionMessage({ name: 'AssertionError', message: 'balance is -1' }), 'balance is -1');
  assert.equal(assertionMessage({ name: 'AssertionError', message: '' }), 'check failed');
  assert.equal(assertionMessage({ name: 'AssertionError' }), 'check failed');
  assert.equal(assertionMessage({ name: 'AssertionError', message: { a: 1 } }), 'an object (Object)');
});

test('show: a short text of a wrong value', () => {
  const table: [unknown, string][] = [
    ['10', '"10"'], [10n, '10n'], [Number.NaN, 'NaN'], [undefined, 'undefined'], [null, 'null'],
    [Promise.resolve(1), 'a promise'], [[1], 'an array'], [() => 1, 'a function'],
    [new Set(), 'an object (Set)'], [Object.create(null), 'an object (no class)'], [Symbol('s'), 'Symbol(s)'],
  ];
  for (const [v, want] of table) assert.equal(show(v), want);
});

test('causeLines: one line for each cause, none without a cause', () => {
  assert.equal(causeLines(new Error('top')), '');
  assert.equal(causeLines('top'), '');
  const e = new Error('top', { cause: new TypeError('mid', { cause: 'root' }) });
  assert.equal(causeLines(e), 'caused by: TypeError: mid\ncaused by: string: root');
  let deep: Error = new Error('end');
  for (let i = 0; i < 150; i++) deep = new Error('x', { cause: deep });
  assert.equal(causeLines(deep).split('\n').length, 100);
});

test('ConfigurationError: the prefix, the places and within', () => {
  const e = new ConfigurationError('needs min <= max');
  assert.equal(e.message, 'lexlegis: configuration error: needs min <= max');
  const placed = e.within('input amount').within('action withdraw').within('law wallet');
  assert.equal(placed.message, 'lexlegis: configuration error: law wallet, action withdraw, input amount: needs min <= max');
  assert.deepEqual(placed.where, ['law wallet', 'action withdraw', 'input amount']);
  assert.equal(placed.name, 'ConfigurationError');
  // RP-6: a runner prints the enumerable fields of an error, and these hold unescaped text from the law.
  assert.deepEqual(Object.keys(placed).filter((k) => k === 'what' || k === 'where'), []);
});

test('errorType: the walk of the error type (ADR 0002 and its amendment)', () => {
  class Own extends Error {}
  const readThrows = (key: string) => {
    const e = new Error('x');
    Object.defineProperty(e, key, { get() { throw new Error('no'); } });
    return e;
  };
  const proxy = new Proxy(new Error('p'), { get() { throw new Error('trap'); } });
  const other = Object.create(Error.prototype) as Error; // an Error with an inherited constructor
  const table: [unknown, string[]][] = [
    [new Error('x'), ['Error']],
    [new TypeError('x', { cause: new RangeError('y') }), ['TypeError', 'RangeError']],
    [new Own('x'), ['Own']],
    ['s', ['string']],
    [3, ['number']],
    [null, ['object']],
    [undefined, ['undefined']],
    [{ cause: new Error('not followed') }, ['object']],
    [new Error('x', { cause: 'plain' }), ['Error', 'string']],
    [new Error('x', { cause: undefined }), ['Error', 'undefined']],
    [new Error('x', { cause: null }), ['Error', 'object']],
    [new AggregateError([new TypeError('t')], 'a'), ['AggregateError']],
    [readThrows('constructor'), ['<unreadable>']],
    [readThrows('cause'), ['Error', '<unreadable>']],
    [proxy, ['<unreadable>']],
    [other, ['Error']],
  ];
  for (const [v, want] of table) assert.deepEqual(errorType(v), want, String(want));
  // A cause cycle ends after 100 values.
  const a = new Error('a');
  const b = new RangeError('b', { cause: a });
  a.cause = b;
  assert.equal(errorType(a).length, 100);
  let deep: Error = new Error('end');
  for (let i = 0; i < 98; i++) deep = new Error('x', { cause: deep });
  assert.equal(errorType(deep).length, 99);
  // Another realm: not an instanceof Error.
  assert.deepEqual(errorType(vm.runInNewContext('new TypeError("x")')), ['object']);
});

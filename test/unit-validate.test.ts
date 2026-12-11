import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigurationError } from '../src/errors.ts';
import { Gen } from '../src/gen.ts';
import { action, Law, type Action } from '../src/law.ts';
import {
  callFactory,
  checkActions,
  checkCondition,
  checkFactoryResult,
  checkList,
  checkMembers,
  checkSame,
  declarations,
  readLimit,
  readRejections,
} from '../src/validate.ts';
import { register } from '../src/lawtest.ts';

const PREFIX = 'lexlegis: configuration error: ';
const refuses = (fn: () => unknown, message: string) =>
  assert.throws(fn, (e: unknown) => {
    assert.ok(e instanceof ConfigurationError, String(e));
    assert.equal(e.message, PREFIX + message);
    return true;
  });

class OkLaw extends Law {
  given() {}
  actions() { return [action('go', {}, () => {})]; }
  check() {}
}
class OtherLaw extends OkLaw {}
class Rejection extends Error {}

test('LA-1: factory results', () => {
  const seen = new WeakSet<Law>();
  const first = checkFactoryResult(new OkLaw(), undefined, seen);
  refuses(() => checkFactoryResult(undefined, undefined, new WeakSet()), 'factory: the factory must return a new object of a class that extends Law, got undefined');
  refuses(() => checkFactoryResult({}, undefined, new WeakSet()), 'factory: the factory must return a new object of a class that extends Law, got an object (Object)');
  refuses(
    () => checkFactoryResult(Promise.resolve(new OkLaw()), undefined, new WeakSet()),
    'factory: the factory must return a law object, not a promise. Do not make the factory async',
  );
  refuses(
    () => checkFactoryResult(new OtherLaw(), first, seen),
    'factory: the factory returned an object of class OtherLaw, but of class OkLaw at registration. It must always return the same class',
  );
  refuses(() => checkFactoryResult(first, first, seen), 'factory: the factory returned the same object twice. It must return a new object on each call');
  assert.ok(checkFactoryResult(new OkLaw(), first, seen) instanceof OkLaw);
  // A `then` getter that throws is not a promise, and gives a configuration error, not its own error.
  const thenThrows = { get then() { throw new Error('then'); } };
  refuses(() => checkFactoryResult(thenThrows, undefined, new WeakSet()), 'factory: the factory must return a new object of a class that extends Law, got an object (Object)');
  refuses(() => callFactory(() => { throw new Error('boom'); }, undefined, new WeakSet()), 'factory: the factory threw Error: boom');
  // A value that makes instanceof throw, such as a revoked Proxy, gives a configuration error, not a TypeError.
  const revoked = () => {
    const p = Proxy.revocable({}, {});
    p.revoke();
    return p.proxy;
  };
  refuses(() => callFactory(() => { throw revoked(); }, undefined, new WeakSet()), 'factory: the factory threw object: (value cannot be shown)');
  refuses(() => checkFactoryResult(revoked(), undefined, new WeakSet()), 'factory: the factory must return a new object of a class that extends Law, got object');
  // A class name getter that throws gives a configuration error too.
  class NameThrows extends OkLaw {}
  Object.defineProperty(NameThrows, 'name', { get() { throw new Error('name'); } });
  refuses(
    () => checkFactoryResult(new NameThrows(), first, new WeakSet()),
    'factory: the factory returned an object of class (no name), but of class OkLaw at registration. It must always return the same class',
  );
  // A configuration error from a generator in a field keeps its own text.
  refuses(() => callFactory(() => Gen.int(2, 1), undefined, new WeakSet()), 'Gen.int(2, 1) needs two safe integers with min <= max');
});

test('LA-1, LA-10: required and optional members must be functions', () => {
  const without = (m: string, value: unknown) => {
    const l = new OkLaw();
    Object.defineProperty(l, m, { value });
    return l;
  };
  refuses(() => checkMembers(without('check', undefined)), 'check(): the law has no check() method');
  refuses(() => checkMembers(without('given', 5)), 'given(): given must be a method, got 5');
  refuses(() => checkMembers(without('runs', 10)), 'runs(): runs must be a method such as runs() { ... }, got 10');
  refuses(() => checkMembers(without('beforeRun', 'x')), 'beforeRun(): beforeRun must be a method such as beforeRun() { ... }, got "x"');
  assert.doesNotThrow(() => checkMembers(without('runs', () => 3)));
  assert.doesNotThrow(() => checkMembers(new OkLaw()));
  // A getter that throws is a configuration error, so the law does not run and the message is escaped (RP-6).
  const getterThrows = new OkLaw();
  Object.defineProperty(getterThrows, 'given', { get() { throw new Error('boom'); } });
  refuses(() => checkMembers(getterThrows), 'given(): reading given threw Error: boom');
});

test('LA-8, RP-6: a configuration error at registration escapes control and format characters', () => {
  assert.throws(
    () => register(() => { throw new Error('a\x1b[31mb\u202ec'); }),
    (e: unknown) => {
      assert.ok(e instanceof ConfigurationError, String(e));
      assert.equal(e.message, `${PREFIX}factory: the factory threw Error: a\\x1b[31mb\\u202ec`);
      return true;
    },
  );
});

test('LA-10: limits must be safe integers of 1 or more', () => {
  const limit = (value: unknown) => {
    const l = new OkLaw();
    Object.defineProperty(l, 'runs', { value: () => value });
    return l;
  };
  const table: [unknown, string][] = [
    [0, '0'], [-1, '-1'], [1.5, '1.5'], [Number.NaN, 'NaN'], [Infinity, 'Infinity'], ['10', '"10"'], [10n, '10n'],
    [Promise.resolve(10), 'a promise'], [2 ** 53, '9007199254740992'],
  ];
  for (const [v, shown] of table) refuses(() => readLimit(limit(v), 'runs'), `runs(): it must return a safe integer of 1 or more, got ${shown}`);
  assert.equal(readLimit(limit(1), 'runs'), 1);
  assert.equal(readLimit(limit(Number.MAX_SAFE_INTEGER), 'runs'), Number.MAX_SAFE_INTEGER);
  assert.equal(readLimit(new OkLaw(), 'maxActions'), 20);
  const throws = new OkLaw();
  Object.defineProperty(throws, 'maxActions', { value: () => { throw new RangeError('no'); } });
  refuses(() => readLimit(throws, 'maxActions'), 'maxActions(): it threw RangeError: no');
});

test('LA-10: rejections() must return an array of error classes, not Error itself', () => {
  const rej = (fn: () => unknown) => {
    const l = new OkLaw();
    Object.defineProperty(l, 'rejections', { value: fn });
    return l;
  };
  refuses(() => readRejections(rej(() => { throw new Error('x'); })), 'rejections(): it threw Error: x');
  refuses(() => readRejections(rej(() => Rejection)), 'rejections(): it must return an array of error classes, got a function');
  refuses(() => readRejections(rej(() => [undefined])), 'rejections(): entry 0 must be an error class, got undefined');
  refuses(() => readRejections(rej(() => [Rejection, 'E'])), 'rejections(): entry 1 must be an error class, got "E"');
  refuses(() => readRejections(rej(() => [new Rejection()])), 'rejections(): entry 0 must be an error class, got an object (Rejection)');
  refuses(
    () => readRejections(rej(() => [() => Rejection])),
    'rejections(): entry 0 must be an error class, got a function that is not a constructor, such as an arrow function',
  );
  // `instanceof` throws a TypeError for a function whose prototype is not an object.
  function NoProto() {}
  NoProto.prototype = 5;
  refuses(
    () => readRejections(rej(() => [NoProto])),
    'rejections(): entry 0 must be an error class, got a function whose prototype is not an object',
  );
  assert.equal(readRejections(rej(() => [Rejection.bind(null)])).length, 1);
  refuses(
    () => readRejections(rej(() => [Error])),
    'rejections(): entry 0 is Error itself, which would accept almost every thrown value. Name a subclass',
  );
  assert.deepEqual(readRejections(rej(() => [Rejection, TypeError])), [Rejection, TypeError]);
  assert.deepEqual(readRejections(new OkLaw()), []);
});

test('LA-2: action() and actions() results', () => {
  const g = Gen.int(0, 1);
  const table: [() => unknown, string][] = [
    [() => checkActions(Promise.resolve([])), 'actions(): it must return an array of actions, got a promise. Do not make actions() async'],
    [() => checkActions([]), 'actions(): it returned no action. A law needs at least one action'],
    [() => checkActions([{ name: 'x' }]), 'actions(): entry 0 must come from action(), got an object (Object)'],
    [() => checkActions([action('go', {}, () => {}), action('go', {}, () => {})]), 'actions(): two actions have the name go'],
    [() => action('', {}, () => {}), 'an action name must be a non-empty string, got ""'],
    [() => action(5 as never, {}, () => {}), 'an action name must be a non-empty string, got 5'],
    [() => action('a', {}, 'x' as never), 'action a: call must be a function, got "x"'],
    [() => action('a', null as never, () => {}), 'action a: inputs must be a plain object such as {} or { n: Gen.int(0, 9) }, got null'],
    [() => action('a', [g] as never, () => {}), 'action a: inputs must be a plain object such as {} or { n: Gen.int(0, 9) }, got an array'],
    [() => action('a', new Map() as never, () => {}), 'action a: inputs must be a plain object such as {} or { n: Gen.int(0, 9) }, got an object (Map)'],
    [() => action('a', { n: 5 } as never, () => {}), 'action a, input n: an input must be a generator from Gen, got 5'],
    [() => action('a', { n: { spec: g.spec } } as never, () => {}), 'action a, input n: an input must be a generator from Gen, got an object (Object)'],
    [() => action('a', { [Symbol('s')]: g } as never, () => {}), 'action a: an input name must be a string, not a symbol'],
  ];
  for (const [fn, message] of table) refuses(fn, message);
  // One generator object for two actions, and inputs with no prototype, are valid.
  assert.equal(checkActions([action('a', { n: g }, () => {}), action('b', Object.assign(Object.create(null), { n: g }), () => {})]).length, 2);
});

test('LA-4: when once with a function, and a condition result of true or false', () => {
  refuses(() => action('a', {}, () => {}).when(5 as never), 'action a: when needs a function, got 5');
  refuses(() => action('a', {}, () => {}).when(() => true).when(() => true), 'action a: when is called twice. Combine the conditions in one function');
  for (const [v, shown] of [[1, '1'], [Promise.resolve(true), 'a promise'], [undefined, 'undefined']] as const) {
    refuses(() => checkCondition('open', v), `action open: the condition returned ${shown}. A condition must return true or false synchronously`);
  }
  assert.equal(checkCondition('open', false), false);
});

test('LA-5: a computed list must return an array', () => {
  refuses(
    () => checkList('cancel', 'id', new Set([1])),
    'action cancel, input id: the computed list returned an object (Set). A computed list must return an array synchronously',
  );
  refuses(() => checkList('cancel', 'id', undefined), 'action cancel, input id: the computed list returned undefined. A computed list must return an array synchronously');
  assert.deepEqual(checkList('cancel', 'id', []), []);
});

test('LA-6: declarations must stay the same, except values of lists', () => {
  const decl = (as: Action[]) => declarations(as);
  const base = () => [action('a', { n: Gen.int(0, 3), c: Gen.choice([1, 2]), f: Gen.choice(() => [1]) }, () => {}), action('b', {}, () => {})];
  const first = decl(base());
  assert.deepEqual(first.texts, ['a(n: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function))', 'b()']);
  // New objects with the same length, and another computed list, are the same declaration.
  assert.doesNotThrow(() => checkSame(first, decl([action('a', { n: Gen.int(0, 3), c: Gen.choice([{}, {}]), f: Gen.choice(() => [5, 6, 7]) }, () => {}), action('b', {}, () => {})])));
  const why = 'The declarations must be the same in every run. A value that changes belongs in Gen.choice(() => ...)';
  const table: [Action[], string][] = [
    [[action('b', {}, () => {}), base()[0]], 'the actions were [a, b] in the first run, now [b, a]'],
    [[base()[0]], 'the actions were [a, b] in the first run, now [a]'],
    [[action('a', { m: Gen.int(0, 3), c: Gen.choice([1, 2]), f: Gen.choice(() => [1]) }, () => {}), base()[1]],
      'action a was a(n: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function)) in the first run, now a(m: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function))'],
    [[action('a', { n: Gen.int(0, 4), c: Gen.choice([1, 2]), f: Gen.choice(() => [1]) }, () => {}), base()[1]],
      'action a was a(n: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function)) in the first run, now a(n: Gen.int(0, 4), c: Gen.choice(2 values), f: Gen.choice(function))'],
    [[action('a', { n: Gen.bool(), c: Gen.choice([1, 2]), f: Gen.choice(() => [1]) }, () => {}), base()[1]],
      'action a was a(n: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function)) in the first run, now a(n: Gen.bool(), c: Gen.choice(2 values), f: Gen.choice(function))'],
    [[action('a', { n: Gen.int(0, 3), c: Gen.choice([1, 2, 3]), f: Gen.choice(() => [1]) }, () => {}), base()[1]],
      'action a was a(n: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function)) in the first run, now a(n: Gen.int(0, 3), c: Gen.choice(3 values), f: Gen.choice(function))'],
    [[action('a', { n: Gen.int(0, 3), c: Gen.choice(() => [1, 2]), f: Gen.choice(() => [1]) }, () => {}), base()[1]],
      'action a was a(n: Gen.int(0, 3), c: Gen.choice(2 values), f: Gen.choice(function)) in the first run, now a(n: Gen.int(0, 3), c: Gen.choice(function), f: Gen.choice(function))'],
    [[base()[0], action('b', {}, () => {}).when(() => true)], 'action b was b() in the first run, now b().when(...)'],
  ];
  for (const [now, message] of table) refuses(() => checkSame(first, decl(now)), `actions(): ${message}. ${why}`);
  // A name with a line break is not the same as two names.
  const broken = decl([action('a\nb', {}, () => {})]);
  refuses(() => checkSame(broken, decl([action('a', {}, () => {}), action('b', {}, () => {})])), `actions(): the actions were [a\nb] in the first run, now [a, b]. ${why}`);
});

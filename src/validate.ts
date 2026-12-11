import { ConfigurationError } from './errors.ts';
import { genText } from './gen.ts';
import { Action, Law } from './law.ts';
import { describeThrown, isInstance, show } from './thrown.ts';
import type { ErrorClass } from './types.ts';

/** Checks one factory result (LA-1). `seen` holds every earlier result, `first` the result at registration. */
export function checkFactoryResult(value: unknown, first: Law | undefined, seen: WeakSet<Law>): Law {
  const at = ['factory'];
  if (!isInstance(value, Law)) {
    let promise: boolean;
    try {
      promise = value instanceof Promise || typeof (value as { then?: unknown } | null)?.then === 'function';
    } catch {
      promise = false; // a `then` getter that throws: not a promise
    }
    throw new ConfigurationError(
      promise
        ? 'the factory must return a law object, not a promise. Do not make the factory async'
        : `the factory must return a new object of a class that extends Law, got ${show(value)}`,
      at,
    );
  }
  if (first !== undefined && value.constructor !== first.constructor) {
    // A class can replace `name` with a getter that throws.
    const name = (l: Law) => {
      try {
        return String(l.constructor.name) || '(no name)';
      } catch {
        return '(no name)';
      }
    };
    throw new ConfigurationError(
      `the factory returned an object of class ${name(value)}, but of class ${name(first)} at registration. It must always return the same class`,
      at,
    );
  }
  if (seen.has(value)) {
    throw new ConfigurationError('the factory returned the same object twice. It must return a new object on each call', at);
  }
  seen.add(value);
  return value;
}

/** Calls the factory. A throw is a configuration error (ADR 0003 amendment). */
export function callFactory(factory: () => unknown, first: Law | undefined, seen: WeakSet<Law>): Law {
  let value: unknown;
  try {
    value = factory();
  } catch (e) {
    if (isInstance(e, ConfigurationError)) throw e;
    throw new ConfigurationError(`the factory threw ${describeThrown(e)}`, ['factory']);
  }
  return checkFactoryResult(value, first, seen);
}

const REQUIRED = ['given', 'actions', 'check'] as const;
const OPTIONAL = ['rejections', 'runs', 'maxActions', 'beforeRun', 'afterRun'] as const;

/** Checks that each required and optional member is a function (LA-1, LA-10). */
export function checkMembers(law: Law): void {
  // A getter that throws is a configuration error, not an error that escapes the test unescaped.
  const read = (m: (typeof REQUIRED)[number] | (typeof OPTIONAL)[number]): unknown => {
    try {
      return law[m];
    } catch (e) {
      throw new ConfigurationError(`reading ${m} threw ${describeThrown(e)}`, [`${m}()`]);
    }
  };
  for (const m of REQUIRED) {
    const v = read(m);
    if (v === undefined) throw new ConfigurationError(`the law has no ${m}() method`, [`${m}()`]);
    if (typeof v !== 'function') throw new ConfigurationError(`${m} must be a method, got ${show(v)}`, [`${m}()`]);
  }
  for (const m of OPTIONAL) {
    const v = read(m);
    if (typeof v !== 'function') {
      throw new ConfigurationError(`${m} must be a method such as ${m}() { ... }, got ${show(v)}`, [`${m}()`]);
    }
  }
}

/** Reads `runs()` or `maxActions()`: a safe integer of 1 or more (LA-10). */
export function readLimit(law: Law, m: 'runs' | 'maxActions'): number {
  const at = [`${m}()`];
  let v: unknown;
  try {
    v = law[m]();
  } catch (e) {
    throw new ConfigurationError(`it threw ${describeThrown(e)}`, at);
  }
  if (typeof v !== 'number' || !Number.isSafeInteger(v) || v < 1) {
    throw new ConfigurationError(`it must return a safe integer of 1 or more, got ${show(v)}`, at);
  }
  return v;
}

/** True for a value that `new` accepts, so `instanceof` with it cannot throw a TypeError (LA-10). Calls no law code, except a Proxy trap on `prototype`. */
function isConstructor(f: object): boolean {
  try {
    Reflect.construct(String, [], f as ErrorClass);
    return true;
  } catch {
    return false;
  }
}

/** Reads `rejections()`: an array of error classes, not `Error` itself (LA-10). */
export function readRejections(law: Law): ErrorClass[] {
  const at = ['rejections()'];
  let v: unknown;
  try {
    v = law.rejections();
  } catch (e) {
    throw new ConfigurationError(`it threw ${describeThrown(e)}`, at);
  }
  if (!Array.isArray(v)) throw new ConfigurationError(`it must return an array of error classes, got ${show(v)}`, at);
  v.forEach((entry: unknown, i) => {
    if (typeof entry !== 'function') {
      throw new ConfigurationError(`entry ${i} must be an error class, got ${show(entry)}`, at);
    }
    if (!isConstructor(entry)) {
      throw new ConfigurationError(`entry ${i} must be an error class, got a function that is not a constructor, such as an arrow function`, at);
    }
    // `instanceof` throws for an own prototype that is not an object. A bound class has none and stays valid.
    const own = Object.getOwnPropertyDescriptor(entry, 'prototype');
    if (own !== undefined && Object(own.value) !== own.value) {
      throw new ConfigurationError(`entry ${i} must be an error class, got a function whose prototype is not an object`, at);
    }
    if (entry === Error) {
      throw new ConfigurationError(`entry ${i} is Error itself, which would accept almost every thrown value. Name a subclass`, at);
    }
  });
  return v as ErrorClass[];
}

/** Checks the result of `actions()` (LA-2). */
export function checkActions(v: unknown): Action[] {
  const at = ['actions()'];
  if (!Array.isArray(v)) {
    throw new ConfigurationError(`it must return an array of actions, got ${show(v)}. Do not make actions() async`, at);
  }
  if (v.length === 0) throw new ConfigurationError('it returned no action. A law needs at least one action', at);
  const names = new Set<string>();
  v.forEach((a: unknown, i) => {
    if (!(a instanceof Action)) throw new ConfigurationError(`entry ${i} must come from action(), got ${show(a)}`, at);
    if (names.has(a.name)) throw new ConfigurationError(`two actions have the name ${a.name}`, at);
    names.add(a.name);
  });
  return v;
}

/** The declarations of the actions, to compare with the first run (LA-6). */
export interface Declarations {
  names: string[];
  texts: string[];
}

export function declarations(actions: Action[]): Declarations {
  return {
    names: actions.map((a) => a.name),
    texts: actions.map(
      (a) => `${a.name}(${a.inputs.map(([k, g]) => k + ': ' + genText(g.spec)).join(', ')})${a.cond ? '.when(...)' : ''}`,
    ),
  };
}

/** Throws if `now` differs from the declarations of the first run (LA-6). */
export function checkSame(first: Declarations, now: Declarations): void {
  const at = ['actions()'];
  const why = 'The declarations must be the same in every run. A value that changes belongs in Gen.choice(() => ...)';
  if (first.names.length !== now.names.length || first.names.some((n, i) => n !== now.names[i])) {
    throw new ConfigurationError(`the actions were [${first.names.join(', ')}] in the first run, now [${now.names.join(', ')}]. ${why}`, at);
  }
  const i = first.texts.findIndex((t, k) => t !== now.texts[k]);
  if (i >= 0) {
    throw new ConfigurationError(`action ${first.names[i]} was ${first.texts[i]} in the first run, now ${now.texts[i]}. ${why}`, at);
  }
}

/** The result of a condition must be `true` or `false` (LA-4). */
export function checkCondition(name: string, v: unknown): boolean {
  if (typeof v !== 'boolean') {
    throw new ConfigurationError(
      `the condition returned ${show(v)}. A condition must return true or false synchronously`,
      [`action ${name}`],
    );
  }
  return v;
}

/** The result of a computed list must be an array (LA-5). */
export function checkList(name: string, input: string, v: unknown): readonly unknown[] {
  if (!Array.isArray(v)) {
    throw new ConfigurationError(
      `the computed list returned ${show(v)}. A computed list must return an array synchronously`,
      [`action ${name}`, `input ${input}`],
    );
  }
  return v;
}

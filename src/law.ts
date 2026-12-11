import { ConfigurationError } from './errors.ts';
import { InputGen } from './gen.ts';
import { show } from './thrown.ts';

type Inputs = Record<string, InputGen<any>>;
type ArgsOf<I extends Inputs> = { [K in keyof I]: I[K] extends InputGen<infer T> ? T : never };

const isPlainObject = (v: unknown): v is object =>
  typeof v === 'object' && v !== null && [Object.prototype, null].includes(Object.getPrototypeOf(v));

/** One action of a law. `action` creates it and checks its parts (LA-2). */
export class Action {
  /** @internal */
  readonly name: string;
  /** @internal */
  readonly inputs: [string, InputGen<unknown>][];
  /** @internal */
  readonly call: (args: Record<string, unknown>) => unknown;
  /** @internal */
  cond?: () => unknown;

  /** @internal */
  constructor(name: unknown, inputs: unknown, call: unknown) {
    if (typeof name !== 'string' || name === '') {
      throw new ConfigurationError(`an action name must be a non-empty string, got ${show(name)}`);
    }
    const at = [`action ${name}`];
    if (!isPlainObject(inputs)) {
      throw new ConfigurationError(`inputs must be a plain object such as {} or { n: Gen.int(0, 9) }, got ${show(inputs)}`, at);
    }
    if (Object.getOwnPropertySymbols(inputs).length > 0) {
      throw new ConfigurationError('an input name must be a string, not a symbol', at);
    }
    const entries = Object.entries(inputs);
    for (const [key, gen] of entries) {
      if (!InputGen.is(gen)) {
        throw new ConfigurationError(`an input must be a generator from Gen, got ${show(gen)}`, [...at, `input ${key}`]);
      }
    }
    if (typeof call !== 'function') throw new ConfigurationError(`call must be a function, got ${show(call)}`, at);
    this.name = name;
    this.inputs = entries as [string, InputGen<unknown>][];
    this.call = call as (args: Record<string, unknown>) => unknown;
  }

  /** The action is available only while `cond` returns true. Call it once. */
  when(cond: () => boolean): this {
    const at = [`action ${this.name}`];
    if (typeof cond !== 'function') throw new ConfigurationError(`when needs a function, got ${show(cond)}`, at);
    if (this.cond) throw new ConfigurationError('when is called twice. Combine the conditions in one function', at);
    this.cond = cond;
    return this;
  }
}

export function action<I extends Inputs>(name: string, inputs: I, call: (args: ArgsOf<I>) => unknown): Action {
  return new Action(name, inputs, call);
}

/** Passed to `check`. A check that never calls `verify` verifies nothing. */
export class C {
  /** @internal The number of verifications. */
  count = 0;
  /** @internal The message of the first failed verification. */
  failed: string | undefined;
  /** @internal Set when the check settled. Later calls do not count (EX-9). */
  closed = false;
  /** @internal A wrong call of `verify`, kept in case the check catches it. */
  wrong: ConfigurationError | undefined;

  verify(ok: boolean, message: string): void {
    if (this.closed) return;
    if (typeof ok !== 'boolean') {
      this.wrong ??= new ConfigurationError(
        `c.verify needs true or false as its first argument, got ${show(ok)}. A promise here often means a missing await`,
      );
      throw this.wrong;
    }
    this.count++;
    // A JavaScript caller can leave out the message or pass a non-string; the failure must still count.
    if (!ok && this.failed === undefined) this.failed = checkMessage(message);
  }
}

/** The text of a failed verification. */
function checkMessage(message: unknown): string {
  if (typeof message === 'string') return message || 'check failed';
  return message === undefined ? 'check failed' : show(message);
}

type ErrorClass = abstract new (...args: any[]) => Error;

export abstract class Law {
  abstract given(): void | Promise<void>;
  abstract actions(): Action[];
  abstract check(c: C): void | Promise<void>;

  rejections(): ErrorClass[] {
    return [];
  }
  runs(): number {
    return 500;
  }
  maxActions(): number {
    return 20;
  }
  beforeRun(): void | Promise<void> {
    // A law overrides this hook only when it needs setup before each run.
  }
  afterRun(): void | Promise<void> {
    // A law overrides this hook only when it needs cleanup after each run.
  }
}

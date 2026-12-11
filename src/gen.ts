import { ConfigurationError } from './errors.ts';
import { show } from './thrown.ts';

export type Spec =
  | { kind: 'int'; min: number; max: number }
  | { kind: 'bool' }
  | { kind: 'string' }
  | { kind: 'choice'; list: readonly unknown[] | (() => unknown) };

/** Describes the values of one input. `T` is the type of each value. Only `Gen` creates one. */
export class InputGen<T> {
  readonly #spec: Spec;
  /** Only a type: it carries `T` for the arguments of `call`. */
  declare readonly _type?: T;

  /** @internal */
  constructor(spec: Spec) {
    this.#spec = spec;
  }

  /** @internal */
  get spec(): Spec {
    return this.#spec;
  }

  /** @internal True only for a value that `Gen` created. */
  static is(v: unknown): v is InputGen<unknown> {
    return typeof v === 'object' && v !== null && #spec in v;
  }
}

/** The text of a generator in configuration error messages, for example `Gen.int(0, 10)`. */
export function genText(s: Spec): string {
  switch (s.kind) {
    case 'int':
      return `Gen.int(${s.min}, ${s.max})`;
    case 'choice':
      return typeof s.list === 'function' ? 'Gen.choice(function)' : `Gen.choice(${s.list.length} values)`;
    default:
      return `Gen.${s.kind}()`;
  }
}

export const Gen = {
  int(min: number, max: number): InputGen<number> {
    if (!Number.isSafeInteger(min) || !Number.isSafeInteger(max) || min > max) {
      throw new ConfigurationError(`Gen.int(${show(min)}, ${show(max)}) needs two safe integers with min <= max`);
    }
    // `+ 0` turns -0 into 0, so no value is -0 (EX-1).
    return new InputGen({ kind: 'int', min: min + 0, max: max + 0 });
  },
  bool(): InputGen<boolean> {
    return new InputGen({ kind: 'bool' });
  },
  string(): InputGen<string> {
    return new InputGen({ kind: 'string' });
  },
  /** One entry of a list, or of a list that a function computes during a run. A fixed list is copied. */
  choice<T>(values: readonly T[] | (() => readonly T[])): InputGen<T> {
    if (typeof values === 'function') return new InputGen({ kind: 'choice', list: values });
    if (!Array.isArray(values)) {
      throw new ConfigurationError(`Gen.choice(${show(values)}) needs an array or a function that returns an array`);
    }
    if (values.length === 0) throw new ConfigurationError('Gen.choice([]) needs at least one value');
    return new InputGen({ kind: 'choice', list: [...values] });
  },
};

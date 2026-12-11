// Type tests of LA-1 and LA-2. Each @ts-expect-error line must have an error on the next line, or tsc fails.
// It uses the built declarations of the package, by its own name.
import { action, Gen, Law, type C } from '@quodlex/lexlegis';

export class GoodLaw extends Law {
  n = 0;
  given() {}
  actions() {
    return [
      action('add', { n: Gen.int(0, 9), s: Gen.string(), b: Gen.bool(), c: Gen.choice(['x', 'y'] as const) }, ({ n, s, b, c }) => {
        this.n += n + s.length + (b ? 1 : 0) + c.length;
      }),
      action('none', {}, () => {}).when(() => this.n > 0),
    ];
  }
  check(c: C) {
    c.verify(this.n >= 0, 'n is negative');
  }
  override runs() {
    return 10;
  }
}

// @ts-expect-error LA-1: a law class without check
export class NoCheckLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
}

// @ts-expect-error LA-1: a law class without given and actions
export class OnlyCheckLaw extends Law {
  check() {}
}

export const unknownInput = () =>
  // @ts-expect-error LA-2: the input name m does not exist
  action('a', { n: Gen.int(0, 1) }, ({ m }) => m);

export const wrongType = () =>
  // @ts-expect-error LA-2: a number has no toUpperCase
  action('a', { n: Gen.int(0, 1) }, ({ n }) => n.toUpperCase());

export const wrongChoiceType = () =>
  // @ts-expect-error LA-2: a string from the list is not a number
  action('a', { s: Gen.choice(['x']) }, ({ s }): number => s);

export class MisspelledLaw extends GoodLaw {
  // @ts-expect-error noImplicitOverride: an optional method needs override
  maxActions() {
    return 3;
  }
}

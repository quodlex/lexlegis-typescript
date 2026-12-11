// Make input values smaller (RS-6).
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

/** One action add(n) with the generator `gen`. The law fails when `bad(n)`. */
function intLaw(name: string, gen: ReturnType<typeof Gen.int>, bad: (n: number) => boolean) {
  const L = class extends Law {
    n: number | undefined;
    given() {}
    actions() {
      return [
        action('add', { n: gen }, ({ n }) => {
          note(name, `${Object.is(n, -0) ? '-0' : n}`);
          this.n = n;
        }),
      ];
    }
    check(c: C) {
      if (this.n !== undefined && bad(this.n)) note(`${name}-fail`, String(this.n));
      c.verify(this.n === undefined || !bad(this.n), `n is ${this.n}`);
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
}

intLaw('AtLeastTenLaw', Gen.int(0, 1000), (n) => n >= 10);
intLaw('AtMostMinusTenLaw', Gen.int(-1000, -5), (n) => n <= -10);
intLaw('BothSidesLaw', Gen.int(-100, 100), (n) => n >= 5 || n <= -5);
intLaw('SafeRangeLaw', Gen.int(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER), (n) => n > 1000);

/** Fails for every input. */
class MixedLaw extends Law {
  done = false;
  given() {}
  actions() {
    return [action('go', { b: Gen.bool(), s: Gen.string(), c: Gen.choice(['first', 'second', 'third']) }, () => { this.done = true; })];
  }
  check(c: C) {
    c.verify(!this.done, 'went');
  }
}

/** Fails when a string holds the emoji. */
class EmojiLaw extends Law {
  found = false;
  given() {}
  actions() {
    return [action('say', { s: Gen.string() }, ({ s }) => { if (s.includes('😀')) this.found = true; })];
  }
  check(c: C) {
    c.verify(!this.found, 'emoji');
  }
}

/** Fails when a - b is 5. One value alone cannot move. */
class PairLaw extends Law {
  hit = false;
  given() {}
  actions() {
    return [action('pair', { a: Gen.int(0, 100), b: Gen.int(0, 100) }, ({ a, b }) => { if (a - b === 5) this.hit = true; })];
  }
  check(c: C) {
    c.verify(!this.hit, 'a - b is 5');
  }
}

for (const L of [MixedLaw, EmojiLaw, PairLaw]) lawTest(() => new L());

// Gen.int(5, 5) always gives 5 (LA-3).
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class FiveLaw extends OkLaw {
  seen: unknown[] = [];
  override actions() {
    return [action('take', { n: Gen.int(5, 5) }, ({ n }) => { this.seen.push(n); })];
  }
  override check(c: C) {
    c.verify(this.seen.every((n) => n === 5), `saw ${this.seen.join(',')}`);
  }
}

lawTest(() => new FiveLaw());

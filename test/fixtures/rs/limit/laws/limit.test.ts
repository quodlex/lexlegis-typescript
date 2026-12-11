// The limit fixture of RS-9: every shorter list passes, so no candidate is accepted.
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

let runs = 0;

class LimitLaw extends Law {
  count = 0;
  run = 0;
  given() {
    this.count = 0;
    this.run = ++runs;
  }
  actions() {
    return [
      action('tick', { n: Gen.int(0, Number.MAX_SAFE_INTEGER) }, ({ n }) => {
        if (this.run === 1) note('first', String(n));
        this.count++;
      }),
    ];
  }
  check(c: C) {
    c.verify(this.count !== 1500, `count is ${this.count}`);
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1500;
  }
}

lawTest(() => new LimitLaw());

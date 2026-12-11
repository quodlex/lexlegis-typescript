// A law that fails only at step 3 (EX-12).
import { action, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class StepThreeLaw extends OkLaw {
  n = 0;
  override actions() {
    return [action('inc', {}, () => { this.n++; })];
  }
  override check(c: C) {
    c.verify(this.n < 3, 'n reached 3');
  }
}
class ShortLaw extends StepThreeLaw {
  override maxActions() {
    return 2;
  }
}
class LongLaw extends StepThreeLaw {
  override maxActions() {
    return 20;
  }
}

lawTest(() => new ShortLaw());
lawTest(() => new LongLaw());

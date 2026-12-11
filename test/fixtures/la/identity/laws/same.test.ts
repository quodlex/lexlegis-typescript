// Changes that keep the declarations the same (LA-6).
import { action, Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

let computed = 0;
class ComputedLengthLaw extends OkLaw {
  override actions() {
    computed++;
    const list = Array.from({ length: 1 + (computed % 4) }, (_, i) => i * computed);
    return [action('go', { n: Gen.choice(() => list) }, () => {})];
  }
}
class FixedNewObjectsLaw extends OkLaw {
  override actions() {
    return [action('go', { o: Gen.choice([{}, {}]) }, () => {})];
  }
}

lawTest(() => new ComputedLengthLaw());
lawTest(() => new FixedNewObjectsLaw());

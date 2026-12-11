// Count every run (RS-8). Each law notes its hooks in OUT/hooks-<class name>, and the factory notes its calls.
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

abstract class CountedLaw extends Law {
  steps = 0;
  given() {}
  override beforeRun() {
    note(`hooks-${this.constructor.name}`, 'before');
  }
  override afterRun() {
    note(`hooks-${this.constructor.name}`, 'after');
  }
  actions() {
    return [action('go', {}, () => { this.steps++; })];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

/** Fails after two steps in search run 1: the repeat, the empty candidate and one candidate of one step. */
class TwoGoLaw extends CountedLaw {
  override check(c: C) {
    c.verify(this.steps < 2, `steps is ${this.steps}`);
  }
  override maxActions() {
    return 2;
  }
}

let given = 0;
/** Fails from the third run on, so the search fails in run 3. */
class LateLaw extends TwoGoLaw {
  override given() {
    given++;
  }
  override check(c: C) {
    c.verify(given < 3 || this.steps < 2, `steps is ${this.steps}`);
  }
}

class PassSevenLaw extends CountedLaw {
  override runs() {
    return 7;
  }
}

class PassDefaultLaw extends CountedLaw {}

const counted = (make: () => Law) => () => {
  note(`factory-${make.name}`, 'call');
  return make();
};
const seven = () => new PassSevenLaw();

lawTest(() => new TwoGoLaw());
lawTest(() => new LateLaw());
lawTest(counted(seven));
lawTest(() => new PassDefaultLaw());

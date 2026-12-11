// Limits of a law (EX-5).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, note, OkLaw } from './base.ts';

class SmallLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => note('small', 'call'))];
  }
  override runs() {
    return 3;
  }
  override maxActions() {
    return 2;
  }
}

abstract class FourRunsBase extends OkLaw {
  override runs() {
    return 4;
  }
}
class BaseRunsLaw extends FourRunsBase {}

class FieldLimitLaw extends OkLaw {
  n = 2;
  override given() {
    this.n = 10;
  }
  override runs() {
    return this.n;
  }
}

class FactoryThrowsLaw extends OkLaw {
  override beforeRun() {
    note('hooks', 'before');
  }
  override afterRun() {
    note('hooks', 'after');
  }
}

for (const L of [SmallLaw, BaseRunsLaw, FieldLimitLaw]) lawTest(() => new L());
// Registration and test start get a law object. The call for the first run throws.
lawTest(counted('throws', (call) => {
  if (call > 2) throw new Error('factory boom');
  return new FactoryThrowsLaw();
}));

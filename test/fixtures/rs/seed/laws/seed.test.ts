// A seed for every execution (RS-1), and a bad seed (RS-2). Each law notes given and its hooks in OUT/calls.
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

class SeedPassLaw extends Law {
  steps = 0;
  given() {
    note('calls', `given ${this.constructor.name}`);
  }
  override beforeRun() {
    note('calls', `before ${this.constructor.name}`);
  }
  override afterRun() {
    note('calls', `after ${this.constructor.name}`);
  }
  actions() {
    return [action('go', {}, () => { this.steps++; })];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
  override runs() {
    return 3;
  }
}
class SeedCheckLaw extends SeedPassLaw {
  override check(c: C) {
    c.verify(this.steps < 2, `steps is ${this.steps}`);
  }
}
class SeedErrorLaw extends SeedPassLaw {
  override actions() {
    return [action('go', {}, () => { throw new Error('boom'); })];
  }
}
class SeedVacuousLaw extends SeedPassLaw {
  override check() {}
}

for (const L of [SeedPassLaw, SeedCheckLaw, SeedErrorLaw, SeedVacuousLaw]) lawTest(() => new L());

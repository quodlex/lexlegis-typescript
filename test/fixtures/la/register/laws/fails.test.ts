import { type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class FailsLaw extends OkLaw {
  override check(c: C) {
    c.verify(false, 'fails on purpose');
  }
}

lawTest(() => new FailsLaw());

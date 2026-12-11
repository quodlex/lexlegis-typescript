// A thrown value after a failed verification (EX-8).
import { type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class VerifyThenThrowLaw extends OkLaw {
  override check(c: C) {
    c.verify(false, 'first a failed verification');
    throw new Error('after verify');
  }
}

lawTest(() => new VerifyThenThrowLaw());

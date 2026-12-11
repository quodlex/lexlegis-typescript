// A law that passes (LP-5).
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class AlwaysHoldsLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

lawTest(() => new AlwaysHoldsLaw());

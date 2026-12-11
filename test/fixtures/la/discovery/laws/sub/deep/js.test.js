// A .test.js law file two levels down.
import { action, Law } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class JsLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c) {
    c.verify(true, 'ok');
  }
}

lawTest(() => new JsLaw());

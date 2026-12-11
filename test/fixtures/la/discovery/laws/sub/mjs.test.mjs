// A .test.mjs law file in a subdirectory.
import { action, Law } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class MjsLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c) {
    c.verify(true, 'ok');
  }
}

lawTest(() => new MjsLaw());

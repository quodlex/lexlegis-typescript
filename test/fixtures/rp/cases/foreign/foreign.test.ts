// Not under laws/. A law in it writes a record that the runner of the command did not report.
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class ForeignLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

lawTest(() => new ForeignLaw());

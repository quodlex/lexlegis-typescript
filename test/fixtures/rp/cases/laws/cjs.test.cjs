// A law in a .test.cjs file that uses require (RP-2).
const { action, Law } = require('@quodlex/lexlegis');
const { lawTest } = require('@quodlex/lexlegis/node');

class CjsLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c) {
    c.verify(true, 'ok');
  }
}

lawTest(() => new CjsLaw());

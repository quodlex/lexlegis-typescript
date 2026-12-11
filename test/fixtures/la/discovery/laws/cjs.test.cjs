// A .test.cjs law file that loads the package with require.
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

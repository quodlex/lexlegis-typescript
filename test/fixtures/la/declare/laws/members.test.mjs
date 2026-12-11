// JavaScript law classes with a missing or wrong required method (LA-1).
import { action, Law } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class NoCheckLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
}

class CheckFieldLaw extends Law {
  check = 'yes';
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
}

lawTest(() => new NoCheckLaw());
lawTest(() => new CheckFieldLaw());

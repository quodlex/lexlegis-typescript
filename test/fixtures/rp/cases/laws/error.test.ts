// An action throws an unexpected error: reason error.
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class ErrorLaw extends OkLaw {
  override actions() {
    return [action('explode', {}, () => { throw new Error('boom'); })];
  }
}

lawTest(() => new ErrorLaw());

// An action calls process.exit(0) (EX-8).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class ExitLaw extends OkLaw {
  override actions() {
    return [action('leave', {}, () => process.exit(0))];
  }
}

lawTest(() => new ExitLaw());

// Application output in a law, which must not reach standard output of the command.
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class NoisyLaw extends OkLaw {
  override given() {
    console.log('APPLICATION OUTPUT');
    console.error('APPLICATION ERROR OUTPUT');
  }
}

lawTest(() => new NoisyLaw());

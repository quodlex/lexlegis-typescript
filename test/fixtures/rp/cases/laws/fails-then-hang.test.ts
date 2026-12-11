// A law that fails at once, then a law that hangs, in one file so that each runner keeps the order (RP-13).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { FailsLaw, note, OkLaw } from './base.ts';

class AFailsLaw extends FailsLaw {}

class HangLaw extends OkLaw {
  override actions() {
    return [
      action('hang', {}, () => {
        note('hang', 'started');
        setInterval(() => {}, 1000);
        return new Promise(() => {});
      }),
    ];
  }
}

lawTest(() => new AFailsLaw());
lawTest(() => new HangLaw());

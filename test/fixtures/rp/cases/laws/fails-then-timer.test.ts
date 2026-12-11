// A law that fails, then a law in the same file whose action starts a timer that throws after its test ended (RP-3).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { FailsLaw, OkLaw } from './base.ts';

class EarlyFailsLaw extends FailsLaw {}

let started = false;
class LateTimerLaw extends OkLaw {
  override actions() {
    return [
      action('go', {}, () => {
        if (started) return;
        started = true;
        setTimeout(() => {
          throw new Error('late timer');
        }, 0);
      }),
    ];
  }
}

lawTest(() => new EarlyFailsLaw());
lawTest(() => new LateTimerLaw());

// An action starts a timer that throws. The library cannot see it (EX-8).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

let started = false;
class TimerLaw extends OkLaw {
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

lawTest(() => new TimerLaw());

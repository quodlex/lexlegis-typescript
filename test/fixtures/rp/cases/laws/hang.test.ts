// An action awaits a promise that never settles, while a timer keeps the process alive (RP-13).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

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

lawTest(() => new HangLaw());

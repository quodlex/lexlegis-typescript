// A rejected step, then a failed check (RP-5).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { type C } from '@quodlex/lexlegis';
import { OkLaw } from './base.ts';

class Refused extends Error {}

class RejectedLaw extends OkLaw {
  flag = false;
  override actions() {
    return [
      action('refuse', {}, () => {
        this.flag = true;
        throw new Refused('no');
      }),
    ];
  }
  override check(c: C) {
    c.verify(!this.flag, 'flag is set');
  }
  override rejections() {
    return [Refused];
  }
}

lawTest(() => new RejectedLaw());

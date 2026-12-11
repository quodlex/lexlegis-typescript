// One call that takes 2 seconds.
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw, sleep } from './base.ts';

class TwoALaw extends OkLaw {
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1;
  }
  override actions() {
    return [action('wait', {}, () => sleep(2000))];
  }
}

lawTest(() => new TwoALaw());

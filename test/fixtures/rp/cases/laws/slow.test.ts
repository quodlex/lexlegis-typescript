// One call that takes 3 seconds.
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw, sleep } from './base.ts';

class SlowLaw extends OkLaw {
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1;
  }
  override actions() {
    return [action('wait', {}, () => sleep(3000))];
  }
}

lawTest(() => new SlowLaw());

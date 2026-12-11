// A law that takes longer than the testTimeout of the Vitest configuration (LA-8).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class SlowLaw extends OkLaw {
  override actions() {
    return [action('wait', {}, () => new Promise((r) => setTimeout(r, 5)))];
  }
  override runs() {
    return 20;
  }
  override maxActions() {
    return 2;
  }
}

lawTest(() => new SlowLaw());

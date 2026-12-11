// The test process ends during the law: the record stays started.
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class KilledLaw extends OkLaw {
  override actions() {
    return [action('die', {}, () => process.kill(process.pid, 'SIGKILL'))];
  }
}

lawTest(() => new KilledLaw());

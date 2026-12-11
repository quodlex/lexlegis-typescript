// A hook that ends the process (HK-5). Alone in its file, because under node:test it ends the file.
import { lawTest } from '@quodlex/lexlegis/node';
import { HookedLaw } from './base.ts';

class ExitLaw extends HookedLaw {
  override beforeRun() {
    this.log('before');
    process.exit(0);
  }
}

lawTest(() => new ExitLaw());

// beforeRun makes the report directory read-only and fails, so lawTest cannot create the stop file (HK-5).
import { chmodSync } from 'node:fs';
import { lawTest } from '@quodlex/lexlegis/node';
import { HookedLaw } from './base.ts';

class UnwritableLaw extends HookedLaw {
  override beforeRun() {
    this.log('before');
    chmodSync(process.env.LEXLEGIS_REPORT_DIR as string, 0o500);
    throw new Error('before boom');
  }
}

lawTest(() => new UnwritableLaw());

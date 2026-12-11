// An action makes the directory of the JSON report read-only, so the write after the laws fails (RP-8).
import { chmodSync } from 'node:fs';
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class LockLaw extends OkLaw {
  override actions() {
    return [action('lock', {}, () => chmodSync(process.env.JSON_DIR as string, 0o500))];
  }
}

lawTest(() => new LockLaw());

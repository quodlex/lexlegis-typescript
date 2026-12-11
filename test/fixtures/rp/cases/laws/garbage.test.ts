// An action writes a file in the report directory that is not a record.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class GarbageLaw extends OkLaw {
  override actions() {
    return [action('write', {}, () => writeFileSync(join(process.env.LEXLEGIS_REPORT_DIR as string, 'garbage.json'), 'not json'))];
  }
}

lawTest(() => new GarbageLaw());

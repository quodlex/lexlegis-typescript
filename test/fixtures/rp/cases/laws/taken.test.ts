// An action writes its own file at the --json path while the laws run, so the report must not replace it (RP-8).
import { writeFileSync } from 'node:fs';
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class TakenLaw extends OkLaw {
  override actions() {
    return [action('take', {}, () => writeFileSync(process.env.JSON_PATH as string, 'mine'))];
  }
}

lawTest(() => new TakenLaw());

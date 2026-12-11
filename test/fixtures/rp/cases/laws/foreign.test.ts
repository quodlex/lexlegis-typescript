// An action runs node --test on a law file outside laws/ with the inherited environment, so a foreign record appears.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class SpawnsLaw extends OkLaw {
  override runs() {
    return 1;
  }
  override actions() {
    return [
      action('spawn', {}, () => {
        const env = { ...process.env };
        delete env.NODE_TEST_CONTEXT;
        delete env.VITEST;
        spawnSync(process.execPath, ['--test', join(import.meta.dirname, '..', 'foreign', 'foreign.test.ts')], { env });
      }),
    ];
  }
}

lawTest(() => new SpawnsLaw());

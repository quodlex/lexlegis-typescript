// A law that removes the report directory while it runs (RP-1).
import { rmSync } from 'node:fs';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class VanishLaw extends OkLaw {
  override given() {
    rmSync(process.env.LEXLEGIS_REPORT_DIR as string, { recursive: true, force: true });
  }
}

lawTest(() => new VanishLaw());

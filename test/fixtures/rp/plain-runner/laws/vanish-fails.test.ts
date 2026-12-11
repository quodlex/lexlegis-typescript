// A law that removes the report directory while it runs, then fails (RP-1).
import { rmSync } from 'node:fs';
import { lawTest } from '@quodlex/lexlegis/node';
import type { C } from '@quodlex/lexlegis';
import { OkLaw } from './base.ts';

class VanishFailsLaw extends OkLaw {
  override given() {
    rmSync(process.env.LEXLEGIS_REPORT_DIR as string, { recursive: true, force: true });
  }
  override check(c: C) {
    c.verify(false, 'the balance is wrong');
  }
}

lawTest(() => new VanishFailsLaw());

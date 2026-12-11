// The law fails, then afterRun fails in the repeat: the record keeps the failure (RP-5).
import { lawTest } from '@quodlex/lexlegis/node';
import { FailsLaw } from './base.ts';

let calls = 0;
class KeptLaw extends FailsLaw {
  override afterRun() {
    calls++;
    if (calls === 2) throw new Error('connection lost');
  }
}

lawTest(() => new KeptLaw());

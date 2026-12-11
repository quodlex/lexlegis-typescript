// afterRun fails with an escape character in its message (HK-5, RP-6).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class HookFailsLaw extends OkLaw {
  override afterRun() {
    throw new Error('connection \u001b[31mlost');
  }
}

lawTest(() => new HookFailsLaw());

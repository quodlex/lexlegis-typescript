// Two laws whose beforeRun fails after a short wait. Under Vitest with sequence.concurrent they would fail at about
// the same time, but lawTest registers each law with concurrent: false, so the first failure stops the second (HK-5).
import { lawTest } from '@quodlex/lexlegis/node';
import { HookedLaw } from './base.ts';

const wait = () => new Promise((resolve) => setTimeout(resolve, 20));

class OneFailsLaw extends HookedLaw {
  override async beforeRun() {
    this.log('before');
    await wait();
    throw new Error('one boom');
  }
}

class TwoFailsLaw extends HookedLaw {
  override async beforeRun() {
    this.log('before');
    await wait();
    throw new Error('two boom');
  }
}

lawTest(() => new OneFailsLaw());
lawTest(() => new TwoFailsLaw());

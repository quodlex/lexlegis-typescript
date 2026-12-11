// Replay (RS-3). The laws use only c.verify, so they give the same result under each runner.
import { setTimeout } from 'node:timers/promises';
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { FixedLaw } from './base.ts';

/** Two laws with the same seed: each has its own stream, so they give the same steps as FixedLaw. */
class TwinALaw extends FixedLaw {}
class TwinBLaw extends FixedLaw {}

/** Each call awaits a timer of a different length. */
class TimerLaw extends Law {
  calls = 0;
  total = 0;
  given() {
    this.total = 0;
  }
  actions() {
    return [
      action('wait', { n: Gen.int(0, 20) }, async ({ n }) => {
        await setTimeout((this.calls++ * 7) % 13);
        this.total += n;
      }),
    ];
  }
  check(c: C) {
    c.verify(this.total < 30, `total is ${this.total}`);
  }
  override runs() {
    return 50;
  }
  override maxActions() {
    return 10;
  }
}

class VacuousLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check() {}
  override runs() {
    return 5;
  }
}

for (const L of [FixedLaw, TwinALaw, TwinBLaw, TimerLaw, VacuousLaw]) lawTest(() => new L());

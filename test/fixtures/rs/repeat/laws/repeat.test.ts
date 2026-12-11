// Repeat the failure first (RS-4). Module variables carry over between runs on purpose.
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

abstract class GoLaw extends Law {
  steps = 0;
  given() {}
  actions() {
    return [action('go', {}, () => { this.steps++; })];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

let tripped = false;
/** Fails only the first time. */
class FlakyOnceLaw extends GoLaw {
  override check(c: C) {
    if (!tripped && this.steps >= 2) {
      tripped = true;
      c.verify(false, 'once');
    }
    c.verify(true, 'ok');
  }
}

let thrown = 0;
/** The repeat gives another error type. */
class OtherFailureLaw extends GoLaw {
  override actions() {
    return [
      action('go', {}, () => {
        if (thrown++ === 0) throw new RangeError('first');
        throw new TypeError('later');
      }),
    ];
  }
}

class ZeroStepsLaw extends GoLaw {
  override check(c: C) {
    c.verify(false, 'fails at setup');
  }
}

let runs = 0;
/** The message names the run, so the test sees which run gave it. */
class RepeatMessageLaw extends GoLaw {
  run = 0;
  override given() {
    this.run = ++runs;
  }
  override check(c: C) {
    c.verify(this.steps === 0, `run ${this.run}`);
  }
  override maxActions() {
    return 1;
  }
}

for (const L of [FlakyOnceLaw, OtherFailureLaw, ZeroStepsLaw, RepeatMessageLaw]) lawTest(() => new L());

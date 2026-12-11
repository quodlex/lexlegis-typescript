// Hook failures stop the law (HK-5). Each law notes its hook calls in OUT/hooks-<class name>.
import assert from 'node:assert';
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { HookedLaw, note } from './base.ts';

class Rejection extends Error {}

class BeforeThrowsLaw extends HookedLaw {
  override beforeRun() {
    this.log('before');
    throw new Error('before boom');
  }
}
class BeforeRejectsLaw extends HookedLaw {
  override async beforeRun() {
    this.log('before');
    await Promise.resolve();
    throw new Error('before rejects');
  }
}
class AfterThrowsLaw extends HookedLaw {
  override afterRun() {
    this.log('after');
    throw new Error('after boom');
  }
}
class AfterRejectsLaw extends HookedLaw {
  override async afterRun() {
    this.log('after');
    await Promise.resolve();
    throw new Error('after rejects');
  }
}
class ThrowsUndefinedLaw extends HookedLaw {
  override beforeRun() {
    this.log('before');
    throw undefined; // eslint-disable-line @typescript-eslint/only-throw-error
  }
}
class ThrowsStringLaw extends HookedLaw {
  override afterRun() {
    this.log('after');
    throw 'text'; // eslint-disable-line @typescript-eslint/only-throw-error
  }
}
/** A class in rejections() is still a hook failure. */
class ThrowsRejectionLaw extends HookedLaw {
  override rejections() {
    return [Rejection];
  }
  override beforeRun() {
    this.log('before');
    throw new Rejection('listed');
  }
}
/** An AssertionError is a hook failure, not a failed check. */
class ThrowsAssertionLaw extends HookedLaw {
  override afterRun() {
    this.log('after');
    assert.equal(1, 2, 'hook assert');
  }
}
/** The first run fails its check, then its afterRun fails. */
class FoundThenAfterFailsLaw extends HookedLaw {
  n = 0;
  override actions() {
    return [action('go', {}, () => { this.n++; })];
  }
  override check(c: C) {
    c.verify(this.n === 0, `n is ${this.n}`);
  }
  override afterRun() {
    this.log('after');
    throw new Error('after boom');
  }
}
/**
 * add(n) fails when n >= 10, and the message names the run. afterRun fails in the fifth run after the first
 * failed run, during shrinking. Each failed check notes `<run> <n>` in OUT/shrink-hook.
 */
class ShrinkHookLaw extends HookedLaw {
  static runs = 0;
  static failedAt = 0;
  run = 0;
  n = 0;
  override given() {
    this.log('given');
    this.run = ++ShrinkHookLaw.runs;
  }
  override actions() {
    return [action('add', { n: Gen.int(0, 1000) }, ({ n }) => { this.n = n; })];
  }
  override check(c: C) {
    if (this.n >= 10) {
      ShrinkHookLaw.failedAt ||= this.run;
      note('shrink-hook', `${this.run} ${this.n}`);
    }
    c.verify(this.n < 10, `n is ${this.n}, run ${this.run}`);
  }
  override afterRun() {
    this.log('after');
    if (ShrinkHookLaw.failedAt > 0 && this.run === ShrinkHookLaw.failedAt + 5) throw new Error('after boom');
  }
  override runs() {
    return 500;
  }
  override maxActions() {
    return 1;
  }
}
/** The "Failed hook" behavior case. */
class FailedHookLaw extends HookedLaw {
  override beforeRun() {
    throw new Error('before run raised');
  }
  override afterRun() {
    note('failed-hook', 'after ran');
  }
}

for (const L of [
  BeforeThrowsLaw, BeforeRejectsLaw, AfterThrowsLaw, AfterRejectsLaw, ThrowsUndefinedLaw, ThrowsStringLaw,
  ThrowsRejectionLaw, ThrowsAssertionLaw, FoundThenAfterFailsLaw, ShrinkHookLaw, FailedHookLaw,
]) lawTest(() => new L());

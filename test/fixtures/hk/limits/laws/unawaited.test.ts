// afterRun starts a promise that it does not await, and that promise rejects, in a law that otherwise passes (HK-7).
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class UnawaitedLaw extends Law {
  override afterRun() {
    // It rejects at once: a timer could fire after the Vitest worker ends, and the rejection would be lost.
    void Promise.reject(new Error('unawaited reset failed'));
  }
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
  override runs() {
    return 1;
  }
}

lawTest(() => new UnawaitedLaw());

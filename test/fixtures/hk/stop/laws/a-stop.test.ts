// A failed law, then a law whose beforeRun fails, then a later law in the same file (HK-5).
import { action, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, HookedLaw } from './base.ts';

class FirstFailsLaw extends HookedLaw {
  override check(c: C) {
    c.verify(false, 'first fails');
  }
}

class HookFailsLaw extends HookedLaw {
  override beforeRun() {
    this.log('before');
    throw new Error('before boom');
  }
}

class SameFileLaterLaw extends HookedLaw {
  override actions() {
    return [action('go', {}, () => {})];
  }
}

lawTest(counted('first_fails', () => new FirstFailsLaw()));
lawTest(counted('hook_fails', () => new HookFailsLaw()));
lawTest(counted('same_file_later', () => new SameFileLaterLaw()));

// c.verify with a value that is not true or false (LA-12).
import { type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, OkLaw } from './base.ts';

class VerifyPromiseLaw extends OkLaw {
  override async check(c: C) {
    c.verify(Promise.resolve(true) as never, 'missing await');
  }
}
class VerifyNumberLaw extends OkLaw {
  override check(c: C) {
    c.verify(1 as never, 'a number');
  }
}
class VerifyCaughtLaw extends OkLaw {
  override check(c: C) {
    try {
      c.verify('yes' as never, 'a string');
    } catch {
      // The law hides the error. The library still sees it.
    }
    c.verify(true, 'ok');
  }
}

lawTest(counted('verify_promise', () => new VerifyPromiseLaw()));
lawTest(() => new VerifyNumberLaw());
lawTest(() => new VerifyCaughtLaw());

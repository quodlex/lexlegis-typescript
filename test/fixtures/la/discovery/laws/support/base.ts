// A support module: its name does not end in .test.<extension>, so it is not a law file (LA-9).
import { action, Law, type C } from '@quodlex/lexlegis';

/** An abstract base class with no lawTest call. Each concrete class is a law with its own name. */
export abstract class CountingLaw extends Law {
  count = 0;
  given() {
    this.count = 0;
  }
  actions() {
    return [action('add', {}, () => void this.count++)];
  }
  check(c: C) {
    c.verify(this.count >= 0, 'count is not negative');
  }
  override runs() {
    return 3;
  }
}

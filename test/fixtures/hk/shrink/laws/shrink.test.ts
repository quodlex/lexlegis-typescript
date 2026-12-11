// Reset the runs of shrinking and replay (HK-3). The store lives outside the law, and both hooks reset it.
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

const store: number[] = [];

class StoreLaw extends Law {
  given() {}
  override beforeRun() {
    note('hooks', 'before');
    store.length = 0;
  }
  override afterRun() {
    note('hooks', 'after');
    store.length = 0;
  }
  actions() {
    return [action('add', { n: Gen.int(0, 100) }, ({ n }) => { store.push(n); })];
  }
  check(c: C) {
    const sum = store.reduce((a, b) => a + b, 0);
    c.verify(sum < 150, `sum is ${sum}`);
  }
}

lawTest(() => new StoreLaw());

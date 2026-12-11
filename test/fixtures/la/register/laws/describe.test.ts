// lawTest inside a describe block of the runner (LA-8). The law fails, so each runner prints its test name.
import { type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

const { describe } = process.env.VITEST ? await import('vitest') : await import('node:test');

class InsideDescribeLaw extends OkLaw {
  override check(c: C) {
    c.verify(false, 'inside describe fails on purpose');
  }
}

describe('outer', () => {
  lawTest(() => new InsideDescribeLaw());
});

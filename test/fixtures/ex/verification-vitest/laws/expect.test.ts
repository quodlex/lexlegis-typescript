// expect calls in a check count under Vitest (EX-9). Only the Vitest test runs this fixture.
import { type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/vitest';
import { expect } from 'vitest';
import { action } from '@quodlex/lexlegis';
import { OkLaw } from './base.ts';

const positive = (n: number) => expect(n).toBeGreaterThan(0);

class ExpectOnlyLaw extends OkLaw {
  override check(_c: C) {
    expect(1).toBe(1);
  }
}
class ExpectHelperLaw extends OkLaw {
  override check(_c: C) {
    positive(1);
  }
}
class ExpectFailsLaw extends OkLaw {
  override check(_c: C) {
    expect(1).toBe(2);
  }
}
class ExpectInActionsLaw extends OkLaw {
  override given() {
    expect(1).toBe(1);
  }
  override actions() {
    return [action('go', {}, () => expect(2).toBe(2))];
  }
  override check(_c: C) {}
}

class SoftLaw extends OkLaw {
  override check(c: C) {
    expect.soft(1).toBe(2);
    c.verify(true, 'ok');
  }
}

for (const L of [ExpectOnlyLaw, ExpectHelperLaw, ExpectFailsLaw, ExpectInActionsLaw, SoftLaw]) lawTest(() => new L());

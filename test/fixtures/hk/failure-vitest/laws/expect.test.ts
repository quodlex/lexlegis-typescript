// expect in a hook under Vitest (HK-5). Only the Vitest test runs this fixture.
import { lawTest } from '@quodlex/lexlegis/vitest';
import { expect } from 'vitest';
import { HookedLaw } from './base.ts';

/** A failed expect in a hook is a hook failure. */
class ExpectFailsLaw extends HookedLaw {
  override afterRun() {
    this.log('after');
    expect(1).toBe(2);
  }
}
/** A passing expect in a hook is not a verification, so a check that verifies nothing is vacuous. */
class ExpectPassesLaw extends HookedLaw {
  override beforeRun() {
    expect(1).toBe(1);
  }
  override check() {}
}

lawTest(() => new ExpectFailsLaw());
lawTest(() => new ExpectPassesLaw());

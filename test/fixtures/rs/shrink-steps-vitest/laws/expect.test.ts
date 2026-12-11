// Under Vitest, a failed expect and a failed c.verify are both reason check (RS-5).
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/vitest';
import { expect } from 'vitest';
import { note } from './base.ts';

/** Fails through expect when noise ran, and through c.verify when it did not. */
class ExpectOrVerifyLaw extends Law {
  noise = false;
  broken = false;
  given() {}
  actions() {
    return [action('noise', {}, () => { this.noise = true; }), action('break', {}, () => { this.broken = true; })];
  }
  check(c: C) {
    if (!this.broken) return c.verify(true, 'ok');
    note('expect-or-verify', this.noise ? 'expect' : 'verify');
    if (this.noise) expect(this.broken).toBe(false);
    else c.verify(false, 'broken (verify)');
  }
}

lawTest(() => new ExpectOrVerifyLaw());

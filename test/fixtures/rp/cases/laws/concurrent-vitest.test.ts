// Two laws in describe.concurrent: the first verifies nothing while the second calls expect (ADR 0004 amendment 5).
import { describe, expect } from 'vitest';
import { lawTest } from '@quodlex/lexlegis/vitest';
import { OkLaw, sleep } from './base.ts';

class IdleLaw extends OkLaw {
  override async check() {
    await sleep(20);
  }
}
class BusyLaw extends OkLaw {
  override async check() {
    for (let i = 0; i < 4; i++) {
      await sleep(5);
      expect(i).toBe(i);
    }
  }
}

describe.concurrent('group', () => {
  lawTest(() => new IdleLaw());
  lawTest(() => new BusyLaw());
});

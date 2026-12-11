// Checks that verify nothing (EX-11).
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class NoVerificationLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {})];
  }
  check() {}
}

class LateVerificationLaw extends Law {
  n = 0;
  given() {}
  actions() {
    return [action('add', {}, () => { this.n++; })];
  }
  check(c: C) {
    if (this.n > 0) c.verify(true, 'ok');
  }
}

class BothLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => {}), action('hidden', {}, () => {}).when(() => false)];
  }
  override check() {}
}

for (const L of [NoVerificationLaw, LateVerificationLaw, BothLaw]) lawTest(() => new L());

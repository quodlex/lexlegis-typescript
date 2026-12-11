// The Condition case, and an action whose condition is always false (LA-4).
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class ConditionLaw extends Law {
  isOpen = false;
  given() {}
  actions() {
    return [
      action('open', {}, () => {
        if (this.isOpen) throw new Error('already open');
        this.isOpen = true;
      }).when(() => !this.isOpen),
      action('close', {}, () => {
        if (!this.isOpen) throw new Error('not open');
        this.isOpen = false;
      }).when(() => this.isOpen),
    ];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

class NeverLaw extends OkLaw {
  override actions() {
    return [
      action('go', {}, () => {}),
      action('never', { v: Gen.choice((): number[] => { throw new Error('the list of never was computed'); }) }, () => {
        throw new Error('never was called');
      }).when(() => false),
    ];
  }
}

lawTest(() => new ConditionLaw());
lawTest(() => new NeverLaw());

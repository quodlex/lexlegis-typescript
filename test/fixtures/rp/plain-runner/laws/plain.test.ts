// A law that passes and a law that fails, each with a counted factory (RP-1).
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, OkLaw } from './base.ts';

class PassesLaw extends OkLaw {}

class FailsLaw extends OkLaw {
  balance = 100;
  override actions() {
    return [action('withdraw', { amount: Gen.int(101, 101) }, ({ amount }) => { this.balance -= amount; })];
  }
  override check(c: C) {
    c.verify(this.balance >= 0, `balance is ${this.balance}`);
  }
  override maxActions() {
    return 1;
  }
}

lawTest(counted('passes', () => new PassesLaw()));
lawTest(counted('fails', () => new FailsLaw()));

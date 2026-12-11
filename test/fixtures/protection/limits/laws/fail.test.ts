// A law that fails, because of the bug in src/wallet.ts (LP-5).
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { MemoryStore } from '../fakes/store.ts';
import { InvalidAmount, Wallet } from '../src/wallet.ts';

class WalletNeverNegativeLaw extends Law {
  wallet = new Wallet(new MemoryStore());
  given() {
    this.wallet = new Wallet(new MemoryStore());
  }
  actions() {
    return [action('withdraw', { amount: Gen.int(1, 200) }, ({ amount }) => this.wallet.withdraw(amount))];
  }
  check(c: C) {
    c.verify(this.wallet.balance >= 0, `balance is ${this.wallet.balance}`);
  }
  override rejections() {
    return [InvalidAmount];
  }
}

lawTest(() => new WalletNeverNegativeLaw());

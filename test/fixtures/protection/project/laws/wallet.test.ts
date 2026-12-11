// The passing law of the protection fixture (LP-1, LP-2, LP-3).
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { InvalidAmount, WalletFake } from './support/wallet-fake.ts';

class BalanceNeverNegativeLaw extends Law {
  wallet = new WalletFake();
  given() {
    this.wallet = new WalletFake();
  }
  actions() {
    const amount = { amount: Gen.int(-10, 200) };
    return [
      action('deposit', amount, ({ amount }) => this.wallet.deposit(amount)),
      action('withdraw', amount, ({ amount }) => this.wallet.withdraw(amount)),
    ];
  }
  check(c: C) {
    c.verify(this.wallet.balance >= 0, `balance is ${this.wallet.balance}`);
  }
  override rejections() {
    return [InvalidAmount];
  }
  override runs() {
    return 50;
  }
}

lawTest(() => new BalanceNeverNegativeLaw());

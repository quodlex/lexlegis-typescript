// The wallet law, with the wallet passed by the factory (LA-1).
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted } from './base.ts';

class InvalidAmount extends Error {}

class Wallet {
  balance = 100;
  deposit(n: number) {
    if (n <= 0) throw new InvalidAmount();
    this.balance += n;
  }
  withdraw(n: number) {
    if (n <= 0 || n > this.balance) throw new InvalidAmount();
    this.balance -= n;
  }
}

class BalanceNeverNegativeLaw extends Law {
  wallet: Wallet;
  constructor(wallet: Wallet) {
    super();
    this.wallet = wallet;
  }
  given() {
    // The factory gave a new wallet for this run.
    if (this.wallet.balance !== 100) throw new Error('the wallet is not new');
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
    return 5;
  }
}

lawTest(counted('wallet', () => new BalanceNeverNegativeLaw(new Wallet())));

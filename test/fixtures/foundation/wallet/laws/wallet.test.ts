// The skeleton wallet law. WALLET_BUG=1 turns on the overdraft bug.
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class InvalidAmount extends Error {}

const buggy = process.env.WALLET_BUG === '1';

class Wallet {
  balance = 100;
  deposit(n: number) {
    if (n <= 0) throw new InvalidAmount();
    this.balance += n;
  }
  withdraw(n: number) {
    if (n <= 0) throw new InvalidAmount();
    if (n > this.balance + (buggy ? 1 : 0)) throw new InvalidAmount();
    this.balance -= n;
  }
}

class BalanceNeverNegativeLaw extends Law {
  wallet = new Wallet();
  given() {
    this.wallet = new Wallet();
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
}

lawTest(() => new BalanceNeverNegativeLaw());

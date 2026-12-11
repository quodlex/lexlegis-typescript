// The wallet case of the specification (doc/conformance/wallet.md), with its bug, in plain JavaScript.
import { action, Gen, Law } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class InvalidAmount extends Error {}

class Wallet {
  balance = 100;
  deposit(amount) {
    if (amount <= 0) throw new InvalidAmount();
    this.balance += amount;
  }
  withdraw(amount) {
    if (amount <= 0) throw new InvalidAmount();
    if (amount > this.balance + 1) throw new InvalidAmount(); // the bug: "+ 1"
    this.balance -= amount;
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
  check(c) {
    c.verify(this.wallet.balance >= 0, `balance is ${this.wallet.balance}`);
  }
  rejections() {
    return [InvalidAmount];
  }
}

lawTest(() => new BalanceNeverNegativeLaw());

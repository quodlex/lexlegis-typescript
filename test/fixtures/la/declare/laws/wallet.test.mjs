// The wallet law in plain JavaScript (LA-1).
import { action, Gen, Law } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class InvalidAmount extends Error {}

class Wallet {
  balance = 100;
  deposit(n) {
    if (n <= 0) throw new InvalidAmount();
    this.balance += n;
  }
  withdraw(n) {
    if (n <= 0 || n > this.balance) throw new InvalidAmount();
    this.balance -= n;
  }
}

class JsBalanceNeverNegativeLaw extends Law {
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

lawTest(() => new JsBalanceNeverNegativeLaw());

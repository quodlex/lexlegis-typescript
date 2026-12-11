import { action, Gen, Law, type C } from '../src/index.ts';

export class InvalidAmount extends Error {}

export class Wallet {
  balance = 100;
  buggy: boolean;
  constructor(buggy: boolean) {
    this.buggy = buggy;
  }
  deposit(n: number) {
    if (n <= 0) throw new InvalidAmount();
    this.balance += n;
  }
  withdraw(n: number) {
    if (n <= 0) throw new InvalidAmount();
    // The bug: an overdraft of exactly 1 is allowed.
    if (n > this.balance + (this.buggy ? 1 : 0)) throw new InvalidAmount();
    this.balance -= n;
  }
}

export const walletLaw = (buggy: boolean) =>
  class BalanceNeverNegativeLaw extends Law {
    wallet!: Wallet;
    given() {
      this.wallet = new Wallet(buggy);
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
  };

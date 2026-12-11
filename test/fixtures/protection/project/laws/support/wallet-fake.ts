// A nested support file of the protection fixture (LP-1): an in-memory wallet.
export class InvalidAmount extends Error {}

export class WalletFake {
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

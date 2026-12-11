// The wallet with a bug: withdraw does not check the balance (LP-5).
import type { MemoryStore } from '../fakes/store.ts';

export class InvalidAmount extends Error {}

export class Wallet {
  store: MemoryStore;
  constructor(store: MemoryStore) {
    this.store = store;
    store.set(100);
  }
  get balance(): number {
    return this.store.get();
  }
  withdraw(n: number) {
    if (n <= 0) throw new InvalidAmount();
    this.store.set(this.store.get() - n);
  }
}

// The correct wallet. An alias in the Vitest configuration can put it in place of src/wallet.ts (LP-5).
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
    if (n <= 0 || n > this.store.get()) throw new InvalidAmount();
    this.store.set(this.store.get() - n);
  }
}

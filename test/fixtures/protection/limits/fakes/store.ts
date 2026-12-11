// A fake outside laws/ (LP-5): the store of the wallet balance.
export class MemoryStore {
  value = 0;
  get(): number {
    return this.value;
  }
  set(v: number) {
    this.value = v;
  }
}

const MASK = (1n << 64n) - 1n;

/** splitmix64 on BigInt, so a seed can be any whole number up to 2^63-1. */
export class Rng {
  #s: bigint;

  constructor(seed: bigint) {
    this.#s = seed & MASK;
  }

  next(): bigint {
    this.#s = (this.#s + 0x9e3779b97f4a7c15n) & MASK;
    let z = this.#s;
    z = ((z ^ (z >> 30n)) * 0xbf58476d1ce4e5b9n) & MASK;
    z = ((z ^ (z >> 27n)) * 0x94d049bb133111ebn) & MASK;
    return z ^ (z >> 31n);
  }

  /** Uniform in [0, n), without modulo bias. */
  below(n: bigint): bigint {
    const limit = (1n << 64n) - ((1n << 64n) % n);
    for (;;) {
      const x = this.next();
      if (x < limit) return x % n;
    }
  }

  int(n: number): number {
    return Number(this.below(BigInt(n)));
  }
}

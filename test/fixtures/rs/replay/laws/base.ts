// Shared by the law files of this fixture. Not a law file: the name does not end in .test.ts.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { action, Gen, Law, type C } from '@quodlex/lexlegis';

/** Appends one line to OUT/<file>, which the test reads. */
export const note = (file: string, line: string) => appendFileSync(join(process.env.OUT as string, file), `${line}\n`);

/** The law of the fixed sequence test. Each input kind takes part. */
export class FixedLaw extends Law {
  sum = 0;
  given() {
    this.sum = 0;
  }
  actions() {
    const inputs = { n: Gen.int(-50, 50), s: Gen.string(), b: Gen.bool(), c: Gen.choice(['x', 'y', 'z']) };
    return [action('push', inputs, ({ n, s, b }) => { this.sum += n + (b ? 1 : 0) + [...s].length; })];
  }
  check(c: C) {
    c.verify(this.sum < 100, `sum is ${this.sum}`);
  }
}

// Shared by the law files of this fixture. Not a law file: the name does not end in .test.ts.
// Each test of plan 06 keeps only the law files of its case (test/cli/cli.cases.ts).
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { action, Law, type C } from '@quodlex/lexlegis';

/** Appends one line to OUT/<file>, which the test reads. */
export const note = (file: string, line: string) => appendFileSync(join(process.env.OUT as string, file), `${line}\n`);

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class OkLaw extends Law {
  given() {
    note('given', this.constructor.name);
  }
  actions() {
    return [action('go', {}, () => {})];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
  override runs() {
    return 3;
  }
}

/** Fails at once in the check, with one step. */
export class FailsLaw extends OkLaw {
  override check(c: C) {
    c.verify(false, `${this.constructor.name} is broken`);
  }
}

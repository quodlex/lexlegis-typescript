// Shared by the law files of this fixture. Not a law file: the name does not end in .test.ts.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { action, Law, type C } from '@quodlex/lexlegis';

/** Appends one line to OUT/<file>, which the test reads. */
export const note = (file: string, line: string) => appendFileSync(join(process.env.OUT as string, file), `${line}\n`);

/** Notes `before`, `given` and `after` in OUT/hooks-<class name>, so the test sees which hooks ran. */
export class OkLaw extends Law {
  given() {
    note(`hooks-${this.constructor.name}`, 'given');
  }
  override beforeRun() {
    note(`hooks-${this.constructor.name}`, 'before');
  }
  override afterRun() {
    note(`hooks-${this.constructor.name}`, 'after');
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

/** A factory that notes each call in OUT/factory-<name>. */
export const counted = <T>(name: string, make: (call: number) => T) => {
  let calls = 0;
  return () => {
    calls++;
    note(`factory-${name}`, String(calls));
    return make(calls);
  };
};

// Shared by the law files of this fixture. Not a law file: the name does not end in .test.ts.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

/** Appends one line to OUT/<file>, which the test reads. */
export const note = (file: string, line: string) => appendFileSync(join(process.env.OUT as string, file), `${line}\n`);

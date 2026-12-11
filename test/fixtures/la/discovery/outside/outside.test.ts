// A test file outside laws/. The command must not load it.
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';

appendFileSync(join(process.env.OUT as string, 'loaded'), 'outside.test.ts\n');
throw new Error('outside.test.ts was loaded');

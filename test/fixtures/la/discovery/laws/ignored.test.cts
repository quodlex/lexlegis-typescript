// A .test.cts file is not a law file (ADR 0004 amendment 2). The command must not load it.
const { appendFileSync } = require('node:fs');
const { join } = require('node:path');

appendFileSync(join(process.env.OUT as string, 'loaded'), 'ignored.test.cts\n');
throw new Error('ignored.test.cts was loaded');

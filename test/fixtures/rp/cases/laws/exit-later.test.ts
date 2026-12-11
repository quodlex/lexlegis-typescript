// A law that fails, then a later test in the same file that ends the process (node:test only).
import { test } from 'node:test';
import { lawTest } from '@quodlex/lexlegis/node';
import { FailsLaw } from './base.ts';

class FirstFailsLaw extends FailsLaw {}

lawTest(() => new FirstFailsLaw());
test('later', () => process.exit(1));

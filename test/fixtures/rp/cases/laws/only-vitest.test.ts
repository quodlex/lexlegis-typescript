import { test } from 'vitest';
import { lawTest } from '@quodlex/lexlegis/vitest';
import { OkLaw } from './base.ts';

class OnlyLaw extends OkLaw {}

lawTest(() => new OnlyLaw());
test.only('only plain', () => {});

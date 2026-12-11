// A law inside describe: the test name is the law name without the describe title.
import { describe } from 'vitest';
import { lawTest } from '@quodlex/lexlegis/vitest';
import { OkLaw } from './base.ts';

class GroupedLaw extends OkLaw {}

describe('group', () => {
  lawTest(() => new GroupedLaw());
});

// A .test.mts law file in a subdirectory.
import { lawTest } from '@quodlex/lexlegis/node';
import { CountingLaw } from '../support/base.ts';

class MtsLaw extends CountingLaw {}

lawTest(() => new MtsLaw());

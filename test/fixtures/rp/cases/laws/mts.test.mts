// A law in a .test.mts file (RP-2).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class MtsLaw extends OkLaw {}

lawTest(() => new MtsLaw());

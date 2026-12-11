// The law name dup, also in the other dup file (RP-4).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class DupLaw extends OkLaw {}

lawTest(() => new DupLaw());

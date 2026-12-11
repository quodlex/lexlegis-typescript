import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class ÜberLaw extends OkLaw {}

lawTest(() => new ÜberLaw());

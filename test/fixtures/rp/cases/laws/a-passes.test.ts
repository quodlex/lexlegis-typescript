import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class APassesLaw extends OkLaw {}

lawTest(() => new APassesLaw());

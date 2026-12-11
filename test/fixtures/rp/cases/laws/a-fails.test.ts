import { lawTest } from '@quodlex/lexlegis/node';
import { FailsLaw } from './base.ts';

class AFailsLaw extends FailsLaw {}

lawTest(() => new AFailsLaw());

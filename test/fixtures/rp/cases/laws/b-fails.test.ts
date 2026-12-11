import { lawTest } from '@quodlex/lexlegis/node';
import { FailsLaw } from './base.ts';

class BFailsLaw extends FailsLaw {}

lawTest(() => new BFailsLaw());

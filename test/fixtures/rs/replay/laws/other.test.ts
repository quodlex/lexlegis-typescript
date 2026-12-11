// A second file, so that a test can change the file order (RS-3).
import { lawTest } from '@quodlex/lexlegis/node';
import { FixedLaw } from './base.ts';

class OtherLaw extends FixedLaw {}

lawTest(() => new OtherLaw());

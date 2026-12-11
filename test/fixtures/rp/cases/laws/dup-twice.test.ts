// Two lawTest calls for one law class in one file (RP-4).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class TwiceLaw extends OkLaw {}

lawTest(() => new TwiceLaw());
lawTest(() => new TwiceLaw());

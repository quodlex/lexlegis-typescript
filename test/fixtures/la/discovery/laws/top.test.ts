// A .test.ts law file at the top of laws/, whose law extends an abstract base class of a support module.
import { lawTest } from '@quodlex/lexlegis/node';
import { CountingLaw } from './support/base.ts';

class TopLaw extends CountingLaw {}

lawTest(() => new TopLaw());

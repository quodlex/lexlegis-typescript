// A law in a second file still runs when a law of the first file fails (EX-4).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class SecondFileLaw extends OkLaw {}

lawTest(() => new SecondFileLaw());

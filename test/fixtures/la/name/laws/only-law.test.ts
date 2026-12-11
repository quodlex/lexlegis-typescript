import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class Law extends OkLaw {}

lawTest(() => new Law());

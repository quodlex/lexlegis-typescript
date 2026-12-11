import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class Bad$Law extends OkLaw {}

lawTest(() => new Bad$Law());

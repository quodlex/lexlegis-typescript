// A law name that is a configuration error: the file fails to load.
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class Bad$Law extends OkLaw {}

lawTest(() => new Bad$Law());

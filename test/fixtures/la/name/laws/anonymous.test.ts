import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

lawTest(() => new (class extends OkLaw {})());

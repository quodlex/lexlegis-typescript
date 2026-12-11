// A law that passes, alone in its file (RP-1).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class QuietLaw extends OkLaw {}

lawTest(() => new QuietLaw());

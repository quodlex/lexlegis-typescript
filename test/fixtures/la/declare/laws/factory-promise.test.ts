import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class AsyncLaw extends OkLaw {}

lawTest((async () => new AsyncLaw()) as never);

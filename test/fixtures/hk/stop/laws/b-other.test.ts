// A later law in another file (HK-5).
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, HookedLaw } from './base.ts';

class OtherFileLaterLaw extends HookedLaw {}

lawTest(counted('other_file_later', () => new OtherFileLaterLaw()));

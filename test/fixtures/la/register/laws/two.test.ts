import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class FirstLaw extends OkLaw {}
class SecondLaw extends OkLaw {}

lawTest(() => new FirstLaw());
lawTest(() => new SecondLaw());

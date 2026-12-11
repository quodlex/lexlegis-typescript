// A generator error in a class field: the file fails to load (LA-3).
import { Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class FieldLaw extends OkLaw {
  range = Gen.int(5, 1);
}

lawTest(() => new FieldLaw());

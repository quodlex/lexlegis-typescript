// Factories that go wrong at test start or in a run (LA-1).
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, OkLaw } from './base.ts';

class ThrowsAtStartLaw extends OkLaw {}
class ThrowsInRunLaw extends OkLaw {}
class OtherClassLaw extends OkLaw {}
class SameObjectLaw extends OkLaw {}

lawTest(counted('throws_at_start', (n) => {
  if (n === 2) throw new Error('start boom');
  return new ThrowsAtStartLaw();
}));
lawTest(counted('throws_in_run', (n) => {
  if (n === 3) throw new Error('run boom');
  return new ThrowsInRunLaw();
}));
lawTest(counted('other_class', (n) => (n === 1 ? new OtherClassLaw() : new ThrowsAtStartLaw())));
const one = new SameObjectLaw();
lawTest(counted('same_object', () => one));

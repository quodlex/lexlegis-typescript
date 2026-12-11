// A check that verifies nothing: reason vacuous.
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class VacuousLaw extends OkLaw {
  override check() {}
}

lawTest(() => new VacuousLaw());

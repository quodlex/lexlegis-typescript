// Bounds and zero come often (EX-2).
import { action, Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

class SpecialLaw extends OkLaw {
  override actions() {
    return [
      action('wide', { n: Gen.int(-1000000, 1000000) }, ({ n }) => note('wide', String(n))),
      action('nozero', { n: Gen.int(5, 10) }, ({ n }) => note('nozero', String(n))),
      action('zerobound', { n: Gen.int(0, 1000) }, ({ n }) => note('zerobound', String(n))),
    ];
  }
  override runs() {
    return 50;
  }
}

lawTest(() => new SpecialLaw());

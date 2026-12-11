// Generator errors inside actions() (LA-3).
import { action, Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

const bad = (name: string, make: () => unknown) => {
  const L = class extends OkLaw {
    override actions() {
      return [action('go', { v: make() as never }, () => note('called', name))];
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};

bad('IntRangeLaw', () => Gen.int(200, -10));
bad('IntNanLaw', () => Gen.int(Number.NaN, 1));
bad('IntBigintLaw', () => Gen.int(1n as never, 2));
bad('IntStringLaw', () => Gen.int('1' as never, 2));
bad('EmptyChoiceLaw', () => Gen.choice([]));
bad('SetChoiceLaw', () => Gen.choice(new Set([1]) as never));

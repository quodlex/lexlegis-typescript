// Computed lists that do not return an array (LA-5).
import { action, Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

const bad = (name: string, list: () => unknown) => {
  const L = class extends OkLaw {
    override actions() {
      return [action('pick', { v: Gen.choice(list as never) }, () => {})];
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};

bad('SetListLaw', () => new Set([1]));
bad('UndefinedListLaw', () => undefined);
bad('PromiseListLaw', async () => [1]);

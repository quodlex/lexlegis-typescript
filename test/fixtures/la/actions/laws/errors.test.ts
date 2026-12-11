// Wrong results of actions() and wrong arguments of action() (LA-2).
import { action, Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

const bad = (name: string, make: () => unknown) => {
  const L = class extends OkLaw {
    override actions() {
      return make() as never;
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};

bad('EmptyActionsLaw', () => []);
bad('AsyncActionsLaw', async () => [action('go', {}, () => {})]);
bad('NotActionLaw', () => [{ name: 'go', inputs: {}, call: () => {} }]);
bad('DuplicateLaw', () => [action('go', {}, () => {}), action('go', {}, () => {})]);
bad('EmptyNameLaw', () => [action('', {}, () => {})]);
bad('CallNotFunctionLaw', () => [action('go', {}, 'call' as never)]);
bad('NullInputsLaw', () => [action('go', null as never, () => {})]);
bad('NotGenLaw', () => [action('go', { n: 5 } as never, () => {})]);
bad('SymbolKeyLaw', () => [action('go', { [Symbol('n')]: Gen.bool() } as never, () => {})]);

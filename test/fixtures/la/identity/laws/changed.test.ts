// Declarations that change after the first run (LA-6). Each law changes one thing in its second run.
import { action, Gen } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

const changing = (name: string, make: (first: boolean) => unknown[]) => {
  let runs = 0;
  const L = class extends OkLaw {
    override actions() {
      runs++;
      return make(runs === 1) as never;
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};
const go = (name = 'go') => action(name, {}, () => {});

changing('ChangedDeclarationLaw', (first) => [action('go', { n: Gen.int(0, first ? 10 : 11) }, () => {})]);
changing('NamesLaw', (first) => [go(first ? 'a' : 'b')]);
changing('OrderLaw', (first) => (first ? [go('a'), go('b')] : [go('b'), go('a')]));
changing('InputNameLaw', (first) => [action('go', first ? { n: Gen.bool() } : { m: Gen.bool() }, () => {})]);
changing('KindLaw', (first) => [action('go', { n: first ? Gen.bool() : Gen.string() }, () => {})]);
changing('ListLengthLaw', (first) => [action('go', { n: Gen.choice(first ? [1, 2] : [1, 2, 3]) }, () => {})]);
changing('FixedToComputedLaw', (first) => [action('go', { n: first ? Gen.choice([1]) : Gen.choice(() => [1]) }, () => {})]);
changing('WhenLaw', (first) => [first ? go() : go().when(() => true)]);

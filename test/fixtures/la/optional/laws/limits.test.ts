// Limits of the wrong form (LA-10).
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, OkLaw } from './base.ts';

const limit = (name: string, method: 'runs' | 'maxActions', value: () => unknown) => {
  const L = class extends OkLaw {};
  Object.defineProperty(L.prototype, method, { value });
  Object.defineProperty(L, 'name', { value: name });
  lawTest(counted(name, () => new L()));
};

limit('RunsZeroLaw', 'runs', () => 0);
limit('RunsNegativeLaw', 'runs', () => -1);
limit('RunsFractionLaw', 'runs', () => 1.5);
limit('RunsNanLaw', 'runs', () => Number.NaN);
limit('RunsInfinityLaw', 'runs', () => Infinity);
limit('RunsStringLaw', 'runs', () => '10');
limit('RunsBigintLaw', 'runs', () => 10n);
limit('RunsAsyncLaw', 'runs', async () => 10);
limit('MaxActionsZeroLaw', 'maxActions', () => 0);
limit('RunsThrowsLaw', 'runs', () => {
  throw new Error('runs boom');
});
limit('MaxActionsThrowsLaw', 'maxActions', () => {
  throw new Error('max boom');
});

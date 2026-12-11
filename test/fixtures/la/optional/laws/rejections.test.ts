// rejections() of the wrong form (LA-10).
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, OkLaw } from './base.ts';

class Rejection extends Error {}

const rejections = (name: string, value: (call: number) => unknown) => {
  let calls = 0;
  const L = class extends OkLaw {
    override rejections() {
      calls++;
      return value(calls) as never;
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(counted(name, () => new L()));
};

rejections('RejectionsThrowsLaw', () => {
  throw new Error('rejections boom');
});
rejections('RejectionsNotArrayLaw', () => Rejection);
rejections('RejectionsUndefinedLaw', () => [undefined]);
rejections('RejectionsStringLaw', () => ['Rejection']);
rejections('RejectionsInstanceLaw', () => [new Rejection()]);
rejections('RejectionsErrorLaw', () => [Error]);
// Right at test start, wrong in the first run.
rejections('RejectionsLaterLaw', (call) => (call === 1 ? [Rejection] : 'Rejection'));

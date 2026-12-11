// Inputs, an empty input object, a call that returns a promise and a shared generator (LA-2).
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

class InputsLaw extends OkLaw {
  started = 0;
  finished = 0;
  actions() {
    const shared = Gen.int(0, 5);
    return [
      action('keys', { b: Gen.int(1, 1), a: Gen.bool(), '2': Gen.string() }, (args) => note('keys', Object.keys(args).join(','))),
      action('empty', {}, (args) => note('empty', JSON.stringify(args))),
      action('later', {}, async () => {
        this.started++;
        await new Promise((r) => setTimeout(r, 1));
        this.finished++;
        return 42;
      }),
      action('x', { n: shared }, () => {}),
      action('y', { n: shared }, () => {}),
    ];
  }
  override check(c: C) {
    c.verify(this.started === this.finished, 'a promise of a call was not awaited');
  }
  override runs() {
    return 5;
  }
}

lawTest(() => new InputsLaw());

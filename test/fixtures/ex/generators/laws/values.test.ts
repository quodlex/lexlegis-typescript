// Each generator gives values of its type and range (EX-1). The test reads OUT.
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

const entries = [{ id: 'object' }, undefined, null, () => 'function'];

class ValuesLaw extends OkLaw {
  override actions() {
    const list = [...entries];
    const pick = Gen.choice(list);
    list.push('added after Gen.choice' as never);
    return [
      action('int', { n: Gen.int(-3, 3) }, ({ n }) => note('int', Object.is(n, -0) ? '-0' : String(n))),
      action('wide', { n: Gen.int(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER) }, ({ n }) => note('wide', String(n))),
      action('bool', { b: Gen.bool() }, ({ b }) => note('bool', String(b))),
      action('str', { s: Gen.string() }, ({ s }) => note('str', JSON.stringify(s))),
      action('pick', { v: pick }, ({ v }) => note('pick', String(entries.findIndex((e) => Object.is(e, v))))),
    ];
  }
  override runs() {
    return 100;
  }
}

class MutateLaw extends OkLaw {
  calls = 0;
  override actions() {
    return [
      action('mutate', { n: Gen.int(7, 7) }, (args) => {
        this.calls++;
        (args as { n: number }).n = 999;
      }),
    ];
  }
  override check(c: C) {
    c.verify(this.calls < 1, 'fails after one call on purpose');
  }
}

lawTest(() => new ValuesLaw());
lawTest(() => new MutateLaw());

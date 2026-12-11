// Input values of each kind of RP-6, and a message with more than one line and a control character.
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

class Point {
  x = 1;
}
const cyclic: Record<string, unknown> = { name: 'c' };
cyclic.self = cyclic;
let deep: unknown = 'end';
for (let i = 0; i < 11; i++) deep = [deep];
const getter = Object.defineProperty({}, 'boom', { enumerable: true, get: () => { throw new Error('no'); } });
const tricky = {
  toJSON: () => { note('called', 'toJSON'); return 1; },
  toString: () => { note('called', 'toString'); return 'x'; },
};

const values = {
  null: null, bool: true, text: '<a&b>', esc: 'a\u001bb\u202ec', lone: 'x\ud800', zero: -0, big: 2n ** 63n - 1n,
  nan: Number.NaN, inf: Infinity, ninf: -Infinity, undef: undefined, arr: [1, [2]], date: new Date(0), map: new Map(),
  point: new Point(), fn: () => 1, sym: Symbol('s'), cyclic, deep, getter, tricky,
  noProto: Object.assign(Object.create(null) as object, { a: 1 }),
};

class MappingLaw extends OkLaw {
  steps = 0;
  override actions() {
    return [
      action('show', { v: Gen.choice([values]), list: Gen.choice([[1, 2]]) }, ({ list }) => {
        this.steps++;
        list.push(3);
      }),
    ];
  }
  override check(c: C) {
    c.verify(this.steps === 0, 'line one\nline \u001b two');
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1;
  }
}

lawTest(() => new MappingLaw());

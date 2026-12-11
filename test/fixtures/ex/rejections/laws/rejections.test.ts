// Rejections (EX-6).
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

class Rejection extends Error {}
class SubRejection extends Rejection {}
class Weird extends Error {
  static [Symbol.hasInstance]() {
    return true;
  }
}
class Broken extends Error {
  static [Symbol.hasInstance](): boolean {
    throw new Error('hasInstance boom');
  }
}

class SubclassLaw extends OkLaw {
  k = 0;
  override actions() {
    return [
      action('sub', {}, () => { if (this.k++ % 2 === 0) throw new SubRejection('sub'); }),
      action('later', {}, () => (this.k++ % 2 === 0 ? Promise.reject(new Rejection('async')) : undefined)),
    ];
  }
  override rejections() {
    return [Rejection];
  }
}

class CountLaw extends OkLaw {
  override actions() {
    return [action('reject', {}, () => { note('count', 'call'); throw new Rejection('always'); })];
  }
  override rejections() {
    return [Rejection];
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 5;
  }
}

const throwing = (name: string, value: () => unknown, entries: unknown[]) => {
  const L = class extends OkLaw {
    override actions() {
      return [action('go', {}, () => { throw value(); })];
    }
    override rejections() {
      return entries as never;
    }
    override check(c: C) {
      note(`checks-${name}`, 'check');
      c.verify(true, 'ok');
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};

throwing('NoRejectionsLaw', () => new Rejection('no'), []);
throwing('StringLaw', () => 'text', [Weird]);
throwing('CauseLaw', () => new Error('wrap', { cause: new Rejection('inner') }), [Rejection]);
throwing('AggregateLaw', () => new AggregateError([new Rejection('inner')], 'many'), [Rejection]);
throwing('HasInstanceThrowsLaw', () => new Error('thrown'), [Broken]);

class GivenThrowsEntryLaw extends OkLaw {
  override given() {
    throw new Rejection('from given');
  }
  override rejections() {
    return [Rejection];
  }
}
class CheckThrowsEntryLaw extends OkLaw {
  override check() {
    throw new Rejection('from check');
  }
  override rejections() {
    return [Rejection];
  }
}

class CheckAfterRejectionLaw extends Law {
  broken = false;
  given() {}
  actions() {
    return [action('break', {}, () => { this.broken = true; throw new Rejection('rejected'); })];
  }
  check(c: C) {
    c.verify(!this.broken, 'flag is set');
  }
  override rejections() {
    return [Rejection];
  }
}

for (const L of [SubclassLaw, CountLaw, GivenThrowsEntryLaw, CheckThrowsEntryLaw, CheckAfterRejectionLaw]) lawTest(() => new L());

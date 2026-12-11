// Hooks around every search run (HK-1).
import { action, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, HookedLaw, note, OkLaw } from './base.ts';

/** The "Hooks" behavior case: both hooks count their calls. */
class CountsLaw extends OkLaw {
  override beforeRun() {
    note('count-before', '1');
  }
  override afterRun() {
    note('count-after', '1');
  }
  override runs() {
    return 20;
  }
}

const wait = () => new Promise((r) => setTimeout(r, 10));
/** Each part awaits a timer of 10 ms between its start and its end. */
class OrderLaw extends OkLaw {
  constructor() {
    super();
    note('order', 'factory');
  }
  async part(name: string) {
    note('order', `${name} start`);
    await wait();
    note('order', `${name} end`);
  }
  override async beforeRun() {
    await this.part('before');
  }
  override async given() {
    await this.part('given');
  }
  override actions() {
    return [action('go', {}, () => this.part('action'))];
  }
  override async check(c: C) {
    await this.part('check');
    c.verify(true, 'ok');
  }
  override async afterRun() {
    await this.part('after');
  }
  override maxActions() {
    return 2;
  }
}

/** beforeRun sets a field that every later part of the same run reads. */
class FieldLaw extends OkLaw {
  static current = 0;
  token = 0;
  seen(part: string) {
    note('field', `${part} ${this.token === FieldLaw.current && this.token > 0 ? 'same' : 'other'}`);
  }
  override beforeRun() {
    this.token = ++FieldLaw.current;
  }
  override given() {
    this.seen('given');
  }
  override actions() {
    return [action('go', {}, () => this.seen('action'))];
  }
  override check(c: C) {
    this.seen('check');
    c.verify(true, 'ok');
  }
  override afterRun() {
    this.seen('after');
  }
  override maxActions() {
    return 1;
  }
}

class SyncHooksLaw extends HookedLaw {}
class AsyncHooksLaw extends HookedLaw {
  override async beforeRun() {
    await Promise.resolve();
    this.log('before');
  }
  override async afterRun() {
    await Promise.resolve();
    this.log('after');
  }
}
class NoHooksLaw extends OkLaw {}
class OnlyBeforeLaw extends OkLaw {
  override beforeRun() {
    note('only', 'before');
  }
}
class OnlyAfterLaw extends OkLaw {
  override afterRun() {
    note('only', 'after');
  }
}

/** Each object knows its factory call, so the test sees which objects got hook calls. */
class ProbeLaw extends OkLaw {
  id = 0;
  override beforeRun() {
    note('probe', `before ${this.id}`);
  }
  override afterRun() {
    note('probe', `after ${this.id}`);
  }
}

/** A configuration error before the first run. */
class RunsZeroLaw extends HookedLaw {
  override runs() {
    return 0;
  }
}

lawTest(() => new CountsLaw());
lawTest(() => new OrderLaw());
lawTest(() => new FieldLaw());
for (const L of [SyncHooksLaw, AsyncHooksLaw, NoHooksLaw, OnlyBeforeLaw, OnlyAfterLaw, RunsZeroLaw]) lawTest(() => new L());
lawTest(counted('probe', (call) => Object.assign(new ProbeLaw(), { id: call })));

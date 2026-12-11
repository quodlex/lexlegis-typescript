// Many fresh runs, with a check after each call (EX-4).
import { action, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, note, OkLaw } from './base.ts';

class DefaultLaw extends OkLaw {
  steps = 0;
  override actions() {
    return [action('go', {}, () => { this.steps++; })];
  }
  override check(c: C) {
    if (this.steps === 20) note('full', '20');
    c.verify(true, 'ok');
  }
  override runs() {
    return 500;
  }
}

class OrderLaw extends OkLaw {
  override beforeRun() {
    note('order', 'beforeRun');
  }
  override afterRun() {
    note('order', 'afterRun');
  }
  override given() {
    note('order', 'given');
  }
  override actions() {
    note('order', 'actions');
    return [action('go', {}, () => note('order', 'go'))];
  }
  override rejections() {
    note('order', 'rejections');
    return [];
  }
  override check(c: C) {
    note('order', 'check');
    c.verify(true, 'ok');
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1;
  }
}

const tick = () => new Promise((r) => setTimeout(r, 1));
class AsyncLaw extends OkLaw {
  ready = false;
  started = 0;
  finished = 0;
  override async given() {
    await tick();
    this.ready = true;
  }
  override actions() {
    return [action('go', {}, async () => { this.started++; await tick(); this.finished++; })];
  }
  override async check(c: C) {
    await tick();
    c.verify(this.ready && this.started === this.finished, 'a promise was not awaited');
  }
  override maxActions() {
    return 3;
  }
}

class FreshLaw extends OkLaw {
  touched = false;
  override given() {
    if (this.touched) throw new Error('a field of an earlier run is visible');
  }
  override actions() {
    return [action('touch', {}, () => { this.touched = true; })];
  }
  override runs() {
    return 10;
  }
}

class FourChecksLaw extends OkLaw {
  override check(c: C) {
    note('checks', 'check');
    c.verify(true, 'ok');
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 3;
  }
}

class SetupFailsLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => note('setup-fails', 'called'))];
  }
  override check(c: C) {
    c.verify(false, 'broken after the setup');
  }
}

class RepairLaw extends OkLaw {
  n = 0;
  override actions() {
    return [action('inc', {}, () => { this.n++; })];
  }
  override check(c: C) {
    c.verify(this.n !== 2, 'n is 2');
  }
  override maxActions() {
    return 3;
  }
}

lawTest(() => new DefaultLaw());
lawTest(counted('order', () => (note('order', 'factory'), new OrderLaw())));
for (const L of [AsyncLaw, FreshLaw, FourChecksLaw, SetupFailsLaw, RepairLaw]) lawTest(() => new L());

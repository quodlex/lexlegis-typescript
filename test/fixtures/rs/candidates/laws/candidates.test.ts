// Each candidate is a valid run (RS-7). Laws note what ran in OUT/<law>, with `run` at the start of each run.
import { randomUUID } from 'node:crypto';
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

/** IDs from crypto.randomUUID(), chosen by position. */
class UuidLaw extends Law {
  ids: string[] = [];
  used = false;
  given() {
    note('uuid', 'run');
  }
  actions() {
    return [
      action('create', {}, () => {
        const id = randomUUID();
        note('uuid', `create ${id}`);
        this.ids.push(id);
      }),
      action('use', { id: Gen.choice(() => this.ids) }, ({ id }) => {
        note('uuid', `use ${id}`);
        this.used = true;
      }),
    ];
  }
  check(c: C) {
    c.verify(!this.used, 'used');
  }
}

/** hit is available only after open. */
class CondLaw extends Law {
  opened = false;
  hit = false;
  given() {
    note('cond', 'run');
  }
  actions() {
    return [
      action('open', {}, () => {
        note('cond', 'open');
        this.opened = true;
      }),
      action('noise', {}, () => {}),
      action('hit', {}, () => {
        note('cond', 'hit');
        this.hit = true;
      }).when(() => this.opened),
    ];
  }
  check(c: C) {
    c.verify(!this.hit, 'hit');
  }
}

/** The condition of probe is false until arm ran, and then throws. */
class ArmProbeLaw extends Law {
  armed = false;
  given() {}
  actions() {
    return [
      action('arm', {}, () => { this.armed = true; }),
      action('probe', {}, () => {}).when(() => {
        if (this.armed) throw new Error('probe broke');
        return false;
      }),
    ];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

class ConditionThrowsLaw extends Law {
  given() {}
  actions() {
    return [action('go', {}, () => {}).when(() => { throw new Error('condition broke'); })];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

class ChoiceThrowsLaw extends Law {
  given() {}
  actions() {
    return [action('go', { v: Gen.choice((): number[] => { throw new Error('choice broke'); }) }, () => {})];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}

let runs = 0;
/** From run 4, actions() declares another action: a configuration error in the second candidate. */
class ConfigInShrinkLaw extends Law {
  steps = 0;
  given() {
    runs++;
  }
  actions() {
    const go = action('go', {}, () => { this.steps++; });
    return runs >= 4 ? [go, action('extra', {}, () => {})] : [go];
  }
  check(c: C) {
    c.verify(this.steps < 2, `steps is ${this.steps}`);
  }
  override maxActions() {
    return 2;
  }
}

for (const L of [UuidLaw, CondLaw, ArmProbeLaw, ConditionThrowsLaw, ChoiceThrowsLaw, ConfigInShrinkLaw]) lawTest(() => new L());

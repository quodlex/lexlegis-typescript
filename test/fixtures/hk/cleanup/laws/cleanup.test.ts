// afterRun after a run that does not pass (HK-2). Each law notes its hook calls in OUT/hooks-<class name>.
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { counted, HookedLaw } from './base.ts';

class Rejection extends Error {}

/** afterRun awaits a timer, so a next run that does not wait would start between its two lines. */
class CheckFailsLaw extends HookedLaw {
  override check(c: C) {
    c.verify(false, 'check fails');
  }
  override async afterRun() {
    this.log('after');
    await new Promise((r) => setTimeout(r, 5));
    this.log('after end');
  }
}
class GivenThrowsLaw extends HookedLaw {
  override given() {
    this.log('given');
    throw new Error('given boom');
  }
}
class GivenRejectsLaw extends HookedLaw {
  override async given() {
    this.log('given');
    await Promise.resolve();
    throw new Error('given rejects');
  }
}
class ActionsThrowsLaw extends HookedLaw {
  override actions(): never {
    throw new Error('actions boom');
  }
}
class ConditionThrowsLaw extends HookedLaw {
  override actions() {
    return [action('go', {}, () => {}).when(() => { throw new Error('condition boom'); })];
  }
}
class ChoiceThrowsLaw extends HookedLaw {
  override actions() {
    return [action('go', { v: Gen.choice((): number[] => { throw new Error('choice boom'); }) }, () => {})];
  }
}
class ActionThrowsLaw extends HookedLaw {
  override actions() {
    return [action('go', {}, () => { throw new Error('action boom'); })];
  }
}
class ActionRejectsLaw extends HookedLaw {
  override actions() {
    return [action('go', {}, () => Promise.reject(new Error('action rejects')))];
  }
}
class CheckThrowsLaw extends HookedLaw {
  override check(): never {
    throw new TypeError('check boom');
  }
}
/** A configuration error in the second run. */
class ChangedDeclarationLaw extends HookedLaw {
  static max = 10;
  override actions() {
    return [action('go', { n: Gen.int(0, ChangedDeclarationLaw.max++) }, () => {})];
  }
}
/** rejections() works at test start and throws in the first run. */
class RejectionsLaterLaw extends HookedLaw {
  static calls = 0;
  override rejections() {
    if (++RejectionsLaterLaw.calls > 1) throw new Error('rejections boom');
    return [Rejection];
  }
}

class FactoryThrowsLaw extends HookedLaw {}
class FactoryOtherLaw extends HookedLaw {}

for (const L of [
  CheckFailsLaw, GivenThrowsLaw, GivenRejectsLaw, ActionsThrowsLaw, ConditionThrowsLaw, ChoiceThrowsLaw,
  ActionThrowsLaw, ActionRejectsLaw, CheckThrowsLaw, ChangedDeclarationLaw, RejectionsLaterLaw,
]) lawTest(() => new L());
// Registration and test start get a law object, the first run does not.
lawTest(counted('throws', (call) => {
  if (call > 2) throw new Error('factory boom');
  return new FactoryThrowsLaw();
}));
lawTest(counted('other', (call) => (call > 2 ? ({} as FactoryOtherLaw) : new FactoryOtherLaw())));

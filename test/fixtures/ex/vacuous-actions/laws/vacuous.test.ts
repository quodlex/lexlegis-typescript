// Actions that the search never accepted (EX-10).
import { action, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class Rejection extends Error {}

class RejectedActionLaw extends Law {
  given() {}
  actions() {
    return [action('open', {}, () => {}), action('close', {}, () => { throw new Rejection('closed'); })];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
  override rejections() {
    return [Rejection];
  }
}

class NeverAvailableLaw extends OkLaw {
  override actions() {
    return [action('a', {}, () => {}).when(() => false), action('b', {}, () => {}).when(() => false)];
  }
}

class NeverSelectedLaw extends OkLaw {
  override actions() {
    return [action('a', {}, () => {}), action('b', {}, () => {})];
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1;
  }
}

let rareCalls = 0;
class AcceptedOnceLaw extends OkLaw {
  override actions() {
    return [action('rare', {}, () => { if (rareCalls++ > 0) throw new Rejection('only once'); })];
  }
  override rejections() {
    return [Rejection];
  }
}

class SeveralLaw extends OkLaw {
  override actions() {
    return [
      action('hidden', {}, () => {}).when(() => false),
      action('refused', {}, () => { throw new Rejection('no way'); }),
      action('fine', {}, () => {}),
    ];
  }
  override rejections() {
    return [Rejection];
  }
}

class FailureWinsLaw extends OkLaw {
  n = 0;
  override actions() {
    return [action('hidden', {}, () => {}).when(() => false), action('inc', {}, () => { this.n++; })];
  }
  override check(c: C) {
    c.verify(this.n < 2, 'n reached 2');
  }
}

for (const L of [RejectedActionLaw, NeverAvailableLaw, NeverSelectedLaw, AcceptedOnceLaw, SeveralLaw, FailureWinsLaw]) lawTest(() => new L());

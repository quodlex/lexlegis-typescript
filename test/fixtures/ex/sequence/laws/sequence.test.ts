// Sequences from available actions (EX-3).
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

class OrderLaw extends OkLaw {
  seq: string[] = [];
  override actions() {
    return [action('a', {}, () => { this.seq.push('a'); }), action('b', {}, () => { this.seq.push('b'); })];
  }
  override check(c: C) {
    if (this.seq.length === 4) note('order', this.seq.join(''));
    c.verify(true, 'ok');
  }
  override runs() {
    return 30;
  }
  override maxActions() {
    return 4;
  }
}

class EvalOrderLaw extends OkLaw {
  override actions() {
    const log = (line: string) => note('eval', line);
    return [
      action('p', { v: Gen.choice(() => (log('list p'), [1])) }, () => {}).when(() => (log('cond p'), true)),
      action('q', { v: Gen.choice(() => (log('list q'), [1])) }, () => {}).when(() => (log('cond q'), false)),
      action('r', { w: Gen.bool(), v: Gen.choice(() => (log('list r'), [1])) }, () => {}),
    ];
  }
  override runs() {
    return 1;
  }
  override maxActions() {
    return 1;
  }
}

class EndsLaw extends OkLaw {
  done = false;
  override actions() {
    return [action('once', {}, () => { this.done = true; note('once', 'called'); }).when(() => !this.done)];
  }
  override runs() {
    return 5;
  }
}

class ConditionThrowsLaw extends OkLaw {
  override actions() {
    return [action('boom', {}, () => {}).when(() => { throw new Error('cond boom'); })];
  }
}

class ChoiceThrowsLaw extends OkLaw {
  override actions() {
    return [action('boom', { v: Gen.choice((): number[] => { throw new Error('list boom'); }) }, () => {})];
  }
}

class StopsLaw extends OkLaw {
  override actions() {
    return [
      action('a', {}, () => {}).when((() => 1) as never),
      action('b', {}, () => {}).when(() => (note('stops', 'cond b'), true)),
    ];
  }
}

for (const L of [OrderLaw, EvalOrderLaw, EndsLaw, ConditionThrowsLaw, ChoiceThrowsLaw, StopsLaw]) lawTest(() => new L());

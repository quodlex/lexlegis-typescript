// Remove steps that do not matter (RS-5).
import assert from 'node:assert';
import { action, Gen, Law, type Action, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note } from './base.ts';

abstract class FlagLaw extends Law {
  broken = false;
  given() {}
  check(c: C) {
    c.verify(!this.broken, 'broken');
  }
}

/** Fails after any one call of break, among harmless actions. */
class BreakAnyLaw extends FlagLaw {
  actions() {
    return [action('noise_a', {}, () => {}), action('noise_b', {}, () => {}), action('break', {}, () => { this.broken = true; })];
  }
}

/** Fails only after open and then break. */
class OpenBreakLaw extends FlagLaw {
  opened = false;
  actions() {
    return [
      action('open', {}, () => { this.opened = true; }),
      action('break', {}, () => { if (this.opened) this.broken = true; }),
      action('noise', {}, () => {}),
    ];
  }
}

/**
 * x is available only before a, and b only after a. b throws the original type when x ran, and another
 * type when it did not, so a candidate without x is another failure.
 */
abstract class TypeLaw extends Law {
  a = false;
  x = false;
  abstract throwIt(x: boolean): never;
  given() {}
  actions(): Action[] {
    return [
      action('x', {}, () => { this.x = true; }).when(() => !this.a),
      action('a', {}, () => { this.a = true; }),
      action('b', {}, () => this.throwIt(this.x)).when(() => this.a),
    ];
  }
  check(c: C) {
    c.verify(true, 'ok');
  }
}
class TypeChangeLaw extends TypeLaw {
  throwIt(x: boolean): never {
    throw x ? new RangeError('with x') : new TypeError('without x');
  }
}
class CauseChangeLaw extends TypeLaw {
  throwIt(x: boolean): never {
    throw new RangeError('outer', { cause: x ? new TypeError('with x') : new SyntaxError('without x') });
  }
}
class StringChangeLaw extends TypeLaw {
  throwIt(x: boolean): never {
    if (x) throw new Error('with x');
    throw 'without x'; // eslint-disable-line @typescript-eslint/only-throw-error
  }
}

/** The message names the value, so the reported message comes from the run of the reported steps. */
class LastMessageLaw extends Law {
  n = 0;
  given() {}
  actions() {
    return [action('add', { n: Gen.int(0, 1000) }, ({ n }) => { this.n = n; })];
  }
  check(c: C) {
    c.verify(this.n < 10, `n is ${this.n}`);
  }
}

/** Fails through c.verify when noise ran, and through node:assert when it did not. */
class AssertOrVerifyLaw extends FlagLaw {
  noise = false;
  actions() {
    return [action('noise', {}, () => { this.noise = true; }), action('break', {}, () => { this.broken = true; })];
  }
  override check(c: C) {
    if (!this.broken) return c.verify(true, 'ok');
    note('assert-or-verify', this.noise ? 'verify' : 'assert');
    if (this.noise) c.verify(false, 'broken (verify)');
    else assert.ok(false, 'broken (assert)');
  }
}

for (const L of [BreakAnyLaw, OpenBreakLaw, TypeChangeLaw, CauseChangeLaw, StringChangeLaw, LastMessageLaw, AssertOrVerifyLaw]) lawTest(() => new L());

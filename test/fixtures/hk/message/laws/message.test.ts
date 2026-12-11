// The text of a hook failure (HK-6).
import { lawTest } from '@quodlex/lexlegis/node';
import { action, type C } from '@quodlex/lexlegis';
import { HookedLaw } from './base.ts';

/** afterRun fails in the third run, after two runs that passed. */
class ErrorMessageLaw extends HookedLaw {
  static runs = 0;
  override afterRun() {
    if (++ErrorMessageLaw.runs === 3) throw new TypeError('connection is closed');
  }
  override runs() {
    return 5;
  }
}
class ValueLaw extends HookedLaw {
  override beforeRun() {
    throw 42; // eslint-disable-line @typescript-eslint/only-throw-error
  }
}
/** A value with no prototype cannot become text. afterRun still runs once. */
class NoTextLaw extends HookedLaw {
  override beforeRun() {
    throw Object.create(null); // eslint-disable-line @typescript-eslint/only-throw-error
  }
}
class GetterLaw extends HookedLaw {
  override afterRun() {
    const e = new Error('hidden');
    Object.defineProperty(e, 'message', { get: () => { throw new Error('no'); } });
    throw e;
  }
}
class CauseLaw extends HookedLaw {
  override beforeRun() {
    throw new Error('outer', { cause: new RangeError('inner') });
  }
}
class BothLaw extends HookedLaw {
  override beforeRun() {
    throw new Error('before boom');
  }
  override afterRun() {
    throw new Error('after boom');
  }
}
/** A configuration error and a hook failure in the same run. */
class ConfigLaw extends HookedLaw {
  override actions() {
    return [];
  }
  override afterRun() {
    throw new Error('after boom');
  }
}
/** A control character in a hook error. */
class EscapeLaw extends HookedLaw {
  override afterRun() {
    throw new Error('bad \u001b[31m red');
  }
}

/** The search run fails, then afterRun fails in the repeat, run 2. */
class RepeatHookLaw extends HookedLaw {
  static runs = 0;
  run = 0;
  n = 0;
  override given() {
    this.run = ++RepeatHookLaw.runs;
  }
  override actions() {
    return [action('go', {}, () => { this.n++; })];
  }
  override check(c: C) {
    c.verify(this.n === 0, `n is ${this.n}, run ${this.run}`);
  }
  override afterRun() {
    if (this.run === 2) throw new Error('after boom');
  }
}

for (const L of [RepeatHookLaw, ErrorMessageLaw, ValueLaw, NoTextLaw, GetterLaw, CauseLaw, BothLaw, ConfigLaw, EscapeLaw]) lawTest(() => new L());

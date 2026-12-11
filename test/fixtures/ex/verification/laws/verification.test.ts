// What a verification is under both runners (EX-9).
import assert from 'node:assert/strict';
import { type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

const checking = (name: string, check: (c: C) => unknown) => {
  const L = class extends OkLaw {
    override check(c: C) {
      return check(c) as void;
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};

checking('VerifyTrueLaw', (c) => c.verify(true, 'total'));
checking('ContinuesLaw', (c) => {
  c.verify(false, 'balance is -1');
  note('continues', 'end of check');
});
checking('FirstMessageLaw', (c) => {
  c.verify(false, 'first');
  c.verify(false, 'second');
});
checking('AssertFailsLaw', () => assert.ok(false, 'assert message'));
checking('AsyncAssertLaw', async () => {
  await new Promise((r) => setTimeout(r, 1));
  assert.equal(1, 2, 'async assert message');
});
checking('PlainAssertionLaw', () => {
  throw { name: 'AssertionError', message: 'plain object' };
});
checking('EmptyAssertionLaw', () => {
  throw { name: 'AssertionError', message: '' };
});
checking('CheckThrowsLaw', () => {
  throw new TypeError('t');
});
checking('LateVerifyLaw', (c) => {
  setTimeout(() => c.verify(false, 'late'), 0);
});
checking('NodeAssertOnlyLaw', () => assert.ok(true));

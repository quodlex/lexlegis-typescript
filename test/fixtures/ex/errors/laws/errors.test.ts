// Unexpected errors and the text of thrown values (EX-7).
import assert from 'node:assert/strict';
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class InvalidAmount extends Error {}

const throwing = (name: string, action_: string, value: () => unknown) => {
  const L = class extends OkLaw {
    override actions() {
      return [action(action_, {}, () => { throw value(); })];
    }
  };
  Object.defineProperty(L, 'name', { value: name });
  lawTest(() => new L());
};

throwing('UnexpectedErrorLaw', 'explode', () => new Error('boom'));
throwing('CustomClassLaw', 'withdraw', () => new InvalidAmount('too much'));
throwing('StringThrowLaw', 'explode', () => 'boom');
throwing('NullThrowLaw', 'explode', () => null);
throwing('UnshowableLaw', 'explode', () => Object.create(null));

class AssertInActionLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => assert.equal(1, 2, 'one is not two'))];
  }
}
class RejectUndefinedLaw extends OkLaw {
  override actions() {
    return [action('explode', {}, () => Promise.reject())];
  }
}
class GivenErrorLaw extends OkLaw {
  override given() {
    throw new Error('given boom');
  }
}
class ActionsErrorLaw extends OkLaw {
  override actions(): never {
    throw new TypeError('actions boom');
  }
}

for (const L of [AssertInActionLaw, RejectUndefinedLaw, GivenErrorLaw, ActionsErrorLaw]) lawTest(() => new L());

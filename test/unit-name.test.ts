import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigurationError } from '../src/errors.ts';
import { lawName, lawNameOf } from '../src/name.ts';

test('lawName: every LA-7 example and the word rule of ADR 0001', () => {
  const table: [string, string][] = [
    ['BalanceNeverNegativeLaw', 'balance_never_negative'],
    ['HTTPRetryLaw', 'http_retry'],
    ['OAuth2TokenLaw', 'o_auth2_token'],
    ['LoginTest', 'login_test'],
    ['Bylaw', 'bylaw'],
    ['Balance_NeverLaw', 'balance_never'],
    ['WalletLaw', 'wallet'],
    ['Wallet', 'wallet'],
    ['Foo2BarLaw', 'foo2_bar'],
    ['XMLHttpLaw', 'xml_http'],
    ['ABLaw', 'ab'],
    ['LawsuitLaw', 'lawsuit'],
    ['LawSuit', 'law_suit'],
    ['LawLaw', 'law'],
    ['aB', 'a_b'],
    ['a1B', 'a1_b'],
    ['A__BLaw', 'a__b'],
  ];
  for (const [cls, want] of table) assert.equal(lawName(cls), want, cls);
});

test('lawName: an empty name, no name and a character outside the rule are configuration errors', () => {
  const table: [string, string][] = [
    ['Law', 'class Law: the law name is empty, because the class name is only Law'],
    ['', 'the law class has no name. Declare it as a named class, for example class WalletLaw extends Law'],
    ['Bad$Law', 'class Bad$Law: a law class name can hold only ASCII letters, digits and _'],
    ['ÜberLaw', 'class ÜberLaw: a law class name can hold only ASCII letters, digits and _'],
    ['Two WordsLaw', 'class Two WordsLaw: a law class name can hold only ASCII letters, digits and _'],
  ];
  for (const [cls, want] of table) {
    assert.throws(
      () => lawName(cls),
      (e: unknown) => e instanceof ConfigurationError && e.message === `lexlegis: configuration error: ${want}`,
      cls,
    );
  }
});

test('lawName: a class name that is not a string, from a static name member, is a configuration error', () => {
  assert.throws(
    () => lawName(5 as unknown as string),
    (e: unknown) => e instanceof ConfigurationError && e.message === 'lexlegis: configuration error: the law class name must be a string, got 5',
  );
});

test('lawNameOf: a static name getter that throws is a configuration error', () => {
  const bad = {
    constructor: {
      get name(): string {
        throw new Error('boom');
      },
    },
  };
  assert.equal(lawNameOf({ constructor: { name: 'WalletLaw' } }), 'wallet');
  assert.throws(
    () => lawNameOf(bad),
    (e: unknown) => e instanceof ConfigurationError && e.message === 'lexlegis: configuration error: reading the law class name threw Error: boom',
  );
});

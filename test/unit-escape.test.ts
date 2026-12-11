import assert from 'node:assert/strict';
import { test } from 'node:test';
import { escape } from '../src/escape.ts';

test('escape: control and format characters and lone surrogates (RP-6)', () => {
  const table: [string, string][] = [
    ['plain <a&b> text', 'plain <a&b> text'],
    ['\u0000', '\\x00'],
    ['a\u001bb', 'a\\x1bb'],
    ['\t\r', '\\x09\\x0d'],
    ['\u007f\u0085', '\\x7f\\x85'],
    ['\u00ad', '\\xad'], // soft hyphen, Cf below U+0100
    ['\u202e', '\\u202e'],
    ['\ufeff', '\\ufeff'],
    ['x\ud800y', 'x\\ud800y'],
    ['\udc00', '\\udc00'],
    ['\u{e0001}', '\\udb40\\udc01'], // a format character outside the Basic Multilingual Plane
    ['😀 é ü', '😀 é ü'],
    ['\\x1b', '\\x1b'], // already escaped text does not change
  ];
  for (const [input, want] of table) assert.equal(escape(input), want, JSON.stringify(input));
});

test('escape: a line break stays only in text with lines', () => {
  assert.equal(escape('a\nb'), 'a\\x0ab');
  assert.equal(escape('a\nb\u001b', true), 'a\nb\\x1b');
  assert.equal(escape('a\r\nb', true), 'a\\x0d\nb');
});

test('escape: escaping twice changes nothing', () => {
  const once = escape('a\u001b\u202e\ud800\n', true);
  assert.equal(escape(once, true), once);
});

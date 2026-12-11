import { test } from 'node:test';

test('plain passes', () => {});
test('plain fails', () => {
  throw new Error('plain boom');
});

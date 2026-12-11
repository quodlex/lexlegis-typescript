import { test } from 'vitest';

test('plain passes', () => {});
test('plain fails', () => {
  throw new Error('plain boom');
});

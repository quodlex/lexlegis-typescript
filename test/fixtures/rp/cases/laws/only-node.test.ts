import { test } from 'node:test';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class OnlyLaw extends OkLaw {}

lawTest(() => new OnlyLaw());
test.only('only plain', () => {});

// A law with no action: a configuration error (Partial run case).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class BBrokenLaw extends OkLaw {
  override actions() {
    return [];
  }
}

lawTest(() => new BBrokenLaw());

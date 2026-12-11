// One reset in a base class, shared by laws (HK-4).
import { lawTest } from '@quodlex/lexlegis/node';
import { note, OkLaw } from './base.ts';

abstract class ResetLaw extends OkLaw {
  override async beforeRun() {
    await new Promise((r) => setTimeout(r, 5));
    note(`reset-${this.constructor.name}`, 'base before');
  }
  override async afterRun() {
    await new Promise((r) => setTimeout(r, 5));
    note(`reset-${this.constructor.name}`, 'base after');
  }
}

class InheritsLaw extends ResetLaw {}

class ExtendsLaw extends ResetLaw {
  override async beforeRun() {
    note(`reset-${this.constructor.name}`, 'own before');
    await super.beforeRun();
    note(`reset-${this.constructor.name}`, 'own before end');
  }
  override async afterRun() {
    await super.afterRun();
    note(`reset-${this.constructor.name}`, 'own after');
  }
  override runs() {
    return 2;
  }
}

lawTest(() => new InheritsLaw());
lawTest(() => new ExtendsLaw());

// Wrong conditions (LA-4).
import { action } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class WhenTwiceLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => {}).when(() => true).when(() => true)];
  }
}
class WhenNotFunctionLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => {}).when(true as never)];
  }
}
class ConditionNumberLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => {}).when((() => 1) as never)];
  }
}
class ConditionPromiseLaw extends OkLaw {
  override actions() {
    return [action('go', {}, () => {}).when((async () => true) as never)];
  }
}
class ItemsLengthLaw extends OkLaw {
  items = [1];
  override actions() {
    return [action('go', {}, () => {}).when((() => this.items.length) as never)];
  }
}

for (const L of [WhenTwiceLaw, WhenNotFunctionLaw, ConditionNumberLaw, ConditionPromiseLaw, ItemsLengthLaw]) lawTest(() => new L());

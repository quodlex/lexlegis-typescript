// Optional members that are not methods, an arrow function field and an inherited method (LA-10).
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class RunsFieldLaw extends OkLaw {
  // @ts-expect-error a field in place of the method
  runs = 10;
}
class BeforeRunFieldLaw extends OkLaw {
  // @ts-expect-error a field in place of the method
  beforeRun = 5;
}
class ArrowRunsLaw extends OkLaw {
  override runs = () => 2;
}
abstract class TwoRunsBase extends OkLaw {
  override runs() {
    return 2;
  }
}
class InheritedRunsLaw extends TwoRunsBase {}

for (const L of [RunsFieldLaw, BeforeRunFieldLaw, ArrowRunsLaw, InheritedRunsLaw]) lawTest(() => new L());

// Values from the setup and earlier actions (LA-5).
import { action, Gen, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';
import { OkLaw } from './base.ts';

class OrdersLaw extends OkLaw {
  ids: string[] = [];
  objects: object[] = [];
  extra: number[] = [];
  bad: string[] = [];
  override given() {
    this.ids = ['from-given'];
    this.objects = [{ id: 1 }];
  }
  override actions() {
    return [
      action('create', {}, () => {
        this.ids.push(`id-${this.ids.length}`);
        this.objects.push({ id: this.objects.length });
        this.extra.push(this.extra.length);
      }),
      action('cancel', { id: Gen.choice(() => this.ids) }, ({ id }) => {
        if (!this.ids.includes(id)) this.bad.push(`cancel got ${id}`);
      }),
      action('touch', { o: Gen.choice(() => this.objects) }, ({ o }) => {
        if (!this.objects.includes(o)) this.bad.push('touch got a copy');
      }),
      action('pair', { a: Gen.int(0, 1), b: Gen.choice(() => this.extra) }, () => {
        if (this.extra.length === 0) this.bad.push('pair ran with an empty list');
      }),
    ];
  }
  override check(c: C) {
    c.verify(this.bad.length === 0, this.bad.join('; '));
  }
  override runs() {
    return 20;
  }
}

lawTest(() => new OrdersLaw());

import { Law, type Action, type C } from '../src/law.ts';
import type { Ctx } from '../src/types.ts';

interface Opts {
  name?: string;
  given?: (self: any) => void | Promise<void>;
  actions: (self: any) => Action[];
  check?: (c: C, self: any) => void | Promise<void>;
  rejections?: () => any[];
  runs?: number;
  maxActions?: number;
  beforeRun?: (self: any) => void | Promise<void>;
  afterRun?: (self: any) => void | Promise<void>;
}

/** Builds a law class on the fly and returns a factory for it. */
export function law(o: Opts): () => Law {
  class Made extends Law {
    given() { return o.given?.(this); }
    actions() { return o.actions(this); }
    check(c: C) { return o.check ? o.check(c, this) : c.verify(true, ''); }
    override rejections() { return o.rejections ? o.rejections() : []; }
    override runs() { return o.runs ?? 500; }
    override maxActions() { return o.maxActions ?? 20; }
    override beforeRun() { return o.beforeRun?.(this); }
    override afterRun() { return o.afterRun?.(this); }
  }
  Object.defineProperty(Made, 'name', { value: o.name ?? 'MadeLaw' });
  return () => new Made();
}

export const newCtx = (factory: () => Law): Ctx => ({
  name: 'made',
  factory,
  count: 0,
  tally: { actions: [], verified: 0 },
  earlier: null,
  maxActions: factory().maxActions(),
});

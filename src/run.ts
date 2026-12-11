import { ConfigurationError, HookError } from './errors.ts';
import { C, type Action, type Law } from './law.ts';
import { encode } from './encode.ts';
import { assertionMessage, describeThrown, errorType, isAssertionError, isInstance, NO_TEXT } from './thrown.ts';
import type { Candidate, Choose, Ctx, ErrorClass, Outcome, Reason, ReportStep } from './types.ts';
import { checkActions, checkCondition, checkList, checkSame, declarations, readRejections } from './validate.ts';

/** A thrown value is a rejection only if it is an object and an `instanceof` an entry (EX-6). Matching can throw. */
function isRejection(e: unknown, rejections: ErrorClass[]): boolean {
  if ((typeof e !== 'object' || e === null) && typeof e !== 'function') return false;
  return rejections.some((R) => e instanceof R);
}

/** One run: factory, beforeRun, the body, afterRun (EX-4). Search, repeat and shrinking all use it. */
export async function runOnce(ctx: Ctx, choose: Choose): Promise<Outcome> {
  const law = ctx.factory();
  ctx.count++;
  const failures: string[] = [];
  let cause: unknown;
  const hook = async (name: 'beforeRun' | 'afterRun') => {
    try {
      await law[name]();
    } catch (e) {
      if (failures.length === 0) cause = e;
      failures.push(`lexlegis: hook failure: law ${ctx.name}, ${name}, run ${ctx.count}: ${describeThrown(e, NO_TEXT)}`);
    }
  };
  let out: Outcome | undefined;
  let bodyError: unknown;
  let threw = false;
  await hook('beforeRun');
  if (failures.length === 0) {
    try {
      out = await body(ctx, law, choose);
    } catch (e) {
      threw = true;
      bodyError = e;
    }
  }
  await hook('afterRun');
  if (failures.length > 0) {
    // HK-6: a configuration error of the same run follows on its own line.
    if (threw) {
      failures.push(bodyError instanceof ConfigurationError ? bodyError.within(`law ${ctx.name}`).message : describeThrown(bodyError));
    }
    throw new HookError(failures.join('\n'), cause, out);
  }
  if (out === undefined) throw bodyError; // body threw
  return out;
}

async function body(ctx: Ctx, law: Law, choose: Choose): Promise<Outcome> {
  const out: Outcome = { steps: [], taken: [] };
  let source = 'setup';
  const at = (s: string) => (source = s);
  const fail = (reason: Reason, message: string, e?: unknown) => {
    out.failure = { reason, message, ...(reason === 'error' ? { errType: JSON.stringify(errorType(e)) } : {}) };
  };
  /** Runs `check` once. Returns false if the run failed. */
  const check = async () => {
    source = 'check';
    const failed = await runCheck(ctx, law);
    if (failed === undefined) return true;
    fail('check', failed);
    return false;
  };

  try {
    await law.given();
    source = 'actions';
    const actions = checkActions(law.actions());
    const rejections = prepare(ctx, law, actions);

    if (!(await check())) return out;
    for (let n = ctx.maxActions; n > 0; n--) {
      if (!(await act(ctx, actions, rejections, choose, out, at))) break;
      if (!(await check())) return out;
    }
  } catch (e) {
    if (isInstance(e, ConfigurationError)) throw e.where.length > 0 ? e : e.within(source);
    fail('error', `${source}: ${describeThrown(e)}`, e);
  }
  return out;
}

/** Checks that the actions match those of earlier runs, reads the rejections, and sets up the tally on the first run. */
function prepare(ctx: Ctx, law: Law, actions: Action[]): ErrorClass[] {
  const decl = declarations(actions);
  if (ctx.earlier === null) ctx.earlier = decl;
  else checkSame(ctx.earlier, decl);
  const rejections = readRejections(law);
  if (ctx.tally.actions.length === 0) {
    ctx.tally.actions = actions.map((a) => ({ name: a.name, available: 0, selected: 0, accepted: 0 }));
  }
  return rejections;
}

/** Runs `check` once. Returns the failure message, or undefined if the check passed. Other errors are thrown. */
async function runCheck(ctx: Ctx, law: Law): Promise<string | undefined> {
  const c = new C();
  const before = ctx.counter?.() ?? 0;
  try {
    await law.check(c);
  } catch (e) {
    c.closed = true;
    if (c.wrong) throw c.wrong;
    if (!isAssertionError(e)) throw e;
    return assertionMessage(e);
  }
  c.closed = true;
  if (c.wrong) throw c.wrong;
  if (c.count > 0 || (ctx.counter?.() ?? 0) > before) ctx.tally.verified++;
  return c.failed;
}

/** Chooses and calls one action. Returns false if no action was chosen. `at` gets the source before each call of law code. */
async function act(
  ctx: Ctx,
  actions: Action[],
  rejections: ErrorClass[],
  choose: Choose,
  out: Outcome,
  at: (source: string) => void,
): Promise<boolean> {
  const tally = ctx.tally.actions;
  const avail = available(actions, at);
  for (const c of avail) tally[c.index].available++;
  if (avail.length === 0) return false;
  const p = choose(avail, actions);
  if (!p) return false;

  const c = avail[p.pick];
  const a = actions[c.index];
  tally[c.index].selected++;
  const values = Object.fromEntries(
    a.inputs.map(([name], i) => {
      const list = c.lists[i]; // set only for a choice input
      return [name, list === undefined ? p.args[i].v : list[p.args[i].v as number]];
    }),
  );
  // Encoded before the call, so a call that changes its argument does not change the report (RP-6).
  const input = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, encode(v)]));
  const step: ReportStep = { action: a.name, input, rejected: false };
  out.steps.push(step);
  out.taken.push({ a: c.index, args: p.args });
  at(`action "${a.name}"`);
  const call = a.call;
  try {
    await call(values);
    tally[c.index].accepted++;
  } catch (e) {
    if (isInstance(e, ConfigurationError) || !isRejection(e, rejections)) throw e;
    step.rejected = true;
    tally[c.index].rejection ??= describeThrown(e);
  }
  return true;
}

/**
 * The available actions: first each condition in declared order, then the computed lists of each action
 * whose condition is true, in input order (EX-3). `at` gets the source before each call of law code.
 */
function available(actions: Action[], at: (source: string) => void): Candidate[] {
  const open = actions.map((a) => {
    const cond = a.cond;
    if (!cond) return true;
    at(`condition "${a.name}"`);
    return checkCondition(a.name, cond());
  });
  const avail: Candidate[] = [];
  actions.forEach((a, index) => {
    if (!open[index]) return;
    at(`choice "${a.name}"`);
    const lists = a.inputs.map(([key, g]) => {
      if (g.spec.kind !== 'choice') return undefined;
      const list = g.spec.list;
      return typeof list === 'function' ? checkList(a.name, key, list()) : list;
    });
    if (lists.some((l) => l?.length === 0)) return;
    avail.push({ index, lists });
  });
  return avail;
}

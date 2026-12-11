import assert from 'node:assert/strict';
import { test } from 'node:test';
import { replayChooser, randomChooser } from '../src/draw.ts';
import { ConfigurationError, HookError } from '../src/errors.ts';
import { Gen } from '../src/gen.ts';
import { action } from '../src/law.ts';
import { Rng } from '../src/prng.ts';
import { runOnce } from '../src/run.ts';
import { law, newCtx } from './helpers.ts';

class Rejected extends Error {}
const go = () => action('go', {}, () => {});
const random = () => randomChooser(new Rng(1n));

test('runOnce: a passing run records its steps, accepted calls are not rejected', async () => {
  const ctx = newCtx(law({ actions: () => [action('inc', { n: Gen.int(1, 1) }, () => {})], maxActions: 3 }));
  const out = await runOnce(ctx, random());
  assert.equal(out.failure, undefined);
  assert.deepEqual(out.steps, Array(3).fill({ action: 'inc', input: { n: '1' }, rejected: false }));
  assert.equal(out.taken.length, 3);
  assert.equal(ctx.count, 1);
  assert.equal(ctx.tally.verified, 4);
});

test('runOnce: the tally keeps counting across runs and keeps the action names', async () => {
  const ctx = newCtx(law({ actions: () => [go()], maxActions: 3 }));
  await runOnce(ctx, random());
  assert.deepEqual(ctx.tally.actions, [{ name: 'go', available: 3, selected: 3, accepted: 3 }]);
  await runOnce(ctx, random());
  assert.deepEqual(ctx.tally.actions, [{ name: 'go', available: 6, selected: 6, accepted: 6 }]);
  assert.equal(ctx.count, 2);
});

test('runOnce: takes exactly maxActions steps, and stops when no action is available', async () => {
  const two = await runOnce(newCtx(law({ actions: () => [go()], maxActions: 2 })), random());
  assert.equal(two.steps.length, 2);
  const none = await runOnce(newCtx(law({ actions: () => [go().when(() => false)] })), random());
  assert.deepEqual(none.steps, []);
  assert.equal(none.failure, undefined);
  let n = 0;
  const stops = await runOnce(newCtx(law({ actions: () => [go().when(() => n++ < 2)], maxActions: 10 })), random());
  assert.equal(stops.steps.length, 2);
});

test('runOnce: an action with an empty computed list is unavailable, a fixed list works', async () => {
  const seen: unknown[] = [];
  const out = await runOnce(
    newCtx(law({ actions: () => [action('pick', { c: Gen.choice(['p', 'q']) }, ({ c }) => { seen.push(c); })], maxActions: 20 })),
    random(),
  );
  assert.equal(out.steps.length, 20);
  assert.ok(seen.every((c) => c === 'p' || c === 'q'));
  const empty = await runOnce(
    newCtx(law({ actions: () => [action('pick', { c: Gen.choice((): string[] => []) }, () => {})] })),
    random(),
  );
  assert.deepEqual(empty.steps, []);
});

test('runOnce: replaying no steps ends the run', async () => {
  const out = await runOnce(newCtx(law({ actions: () => [go()] })), replayChooser([]));
  assert.deepEqual(out.steps, []);
  assert.equal(out.failure, undefined);
});

test('runOnce: failure messages say where the error came from', async () => {
  const failure = async (o: Parameters<typeof law>[0]) => (await runOnce(newCtx(law(o)), random())).failure;
  assert.deepEqual(await failure({ given: () => { throw new Error('g'); }, actions: () => [go()] }), {
    reason: 'error', message: 'setup: Error: g', errType: '["Error"]',
  });
  assert.deepEqual(await failure({ actions: () => { throw new TypeError('a'); } }), {
    reason: 'error', message: 'actions: TypeError: a', errType: '["TypeError"]',
  });
  assert.deepEqual(await failure({ check: () => { throw new Error('c'); }, actions: () => [go()] }), {
    reason: 'error', message: 'check: Error: c', errType: '["Error"]',
  });
  assert.deepEqual(await failure({ actions: () => [action('explode', {}, () => { throw new Error('boom'); })] }), {
    reason: 'error', message: 'action "explode": Error: boom', errType: '["Error"]',
  });
  let n = 0;
  assert.deepEqual(await failure({ actions: () => [go().when(() => { if (n++ > 0) throw new Error('w'); return true; })] }), {
    reason: 'error', message: 'condition "go": Error: w', errType: '["Error"]',
  });
  assert.deepEqual(await failure({ actions: () => [action('choose', { c: Gen.choice(() => { throw new Error('l'); }) }, () => {})] }), {
    reason: 'error', message: 'choice "choose": Error: l', errType: '["Error"]',
  });
});

test('runOnce: a thrown value that makes instanceof throw, such as a revoked Proxy, is an error failure', async () => {
  const revoked = () => {
    const p = Proxy.revocable({}, {});
    p.revoke();
    return p.proxy;
  };
  const failure = async (o: Parameters<typeof law>[0]) => (await runOnce(newCtx(law(o)), random())).failure;
  assert.deepEqual(await failure({ given: () => { throw revoked(); }, actions: () => [go()] }), {
    reason: 'error', message: 'setup: object: (value cannot be shown)', errType: '["<unreadable>"]',
  });
  assert.deepEqual(await failure({ check: () => { throw revoked(); }, actions: () => [go()] }), {
    reason: 'error', message: 'check: object: (value cannot be shown)', errType: '["<unreadable>"]',
  });
});

test('runOnce: a failed check has no error type, and a failed check ends the run at once', async () => {
  const bad = law({ actions: () => [go()], check: (c) => c.verify(false, 'broken') });
  const out = await runOnce(newCtx(bad), random());
  assert.deepEqual(out.failure, { reason: 'check', message: 'broken' });
  assert.deepEqual(out.steps, []); // failed right after setup

  let n = 0;
  const later = law({ actions: () => [go()], check: (c) => c.verify(n++ < 1, 'later') });
  const out2 = await runOnce(newCtx(later), random());
  assert.equal(out2.steps.length, 1);
  assert.deepEqual(out2.failure, { reason: 'check', message: 'later' });
});

test('runOnce: a rejection is recorded and the run goes on', async () => {
  const l = law({
    actions: () => [action('r', {}, () => { throw new Rejected(); })],
    rejections: () => [Rejected],
    maxActions: 4,
  });
  const ctx = newCtx(l);
  const out = await runOnce(ctx, random());
  assert.equal(out.failure, undefined);
  assert.deepEqual(out.steps, Array(4).fill({ action: 'r', input: {}, rejected: true }));
  assert.deepEqual(ctx.tally.actions, [{ name: 'r', available: 4, selected: 4, accepted: 0, rejection: 'Rejected: ' }]);
});

test('runOnce: the declarations must not change between runs', async () => {
  let max = 0;
  const ctx = newCtx(law({ actions: () => [action('a', { x: Gen.int(0, max++) }, () => {})] }));
  await runOnce(ctx, random());
  await assert.rejects(
    runOnce(ctx, random()),
    (e: unknown) => e instanceof ConfigurationError && e.where[0] === 'actions()' && e.what.startsWith('action a was a(x: Gen.int(0, 0))'),
  );
});

test('runOnce: a configuration error from the setup code is not turned into a failure', async () => {
  await assert.rejects(runOnce(newCtx(law({ actions: () => [] })), random()), ConfigurationError);
});

test('runOnce: hook failures stop the search, and afterRun still runs', async () => {
  const calls: string[] = [];
  const beforeFails = law({
    given: () => { calls.push('given'); },
    actions: () => [go()],
    beforeRun: () => { throw new Error('b'); },
    afterRun: () => { calls.push('after'); },
  });
  await assert.rejects(
    runOnce(newCtx(beforeFails), random()),
    (e: unknown) => e instanceof HookError && e.message === 'lexlegis: hook failure: law made, beforeRun, run 1: Error: b',
  );
  assert.deepEqual(calls, ['after']); // the body did not run

  const afterFails = law({ actions: () => [go()], afterRun: () => { throw new Error('a'); } });
  await assert.rejects(
    runOnce(newCtx(afterFails), random()),
    (e: unknown) => e instanceof HookError && e.message === 'lexlegis: hook failure: law made, afterRun, run 1: Error: a',
  );

  const both = law({
    actions: () => [go()],
    beforeRun: () => { throw new Error('b'); },
    afterRun: () => { throw new Error('a'); },
  });
  await assert.rejects(
    runOnce(newCtx(both), random()),
    (e: unknown) => e instanceof HookError && e.message === 'lexlegis: hook failure: law made, beforeRun, run 1: Error: b\nlexlegis: hook failure: law made, afterRun, run 1: Error: a',
  );
});

test('runOnce: a hook failure keeps a configuration error thrown by the same run', async () => {
  const l = law({ actions: () => [], afterRun: () => { throw new Error('a'); } });
  await assert.rejects(
    runOnce(newCtx(l), random()),
    (e: unknown) =>
      e instanceof HookError &&
      e.message ===
        'lexlegis: hook failure: law made, afterRun, run 1: Error: a\nlexlegis: configuration error: law made, actions(): it returned no action. A law needs at least one action',
  );
});

test('runOnce: the hooks run in order around the body, once per run', async () => {
  const calls: string[] = [];
  const l = law({
    given: () => { calls.push('given'); },
    actions: () => [action('a', {}, () => { calls.push('a'); })],
    check: (c) => { calls.push('check'); c.verify(true, ''); },
    maxActions: 1,
    beforeRun: () => { calls.push('before'); },
    afterRun: () => { calls.push('after'); },
  });
  await runOnce(newCtx(l), random());
  assert.deepEqual(calls, ['before', 'given', 'check', 'a', 'check', 'after']);
});

# Replay and shrinking

This guide says how to repeat a failure with its seed, what can stop a seed from repeating it, and how the library shortens a failing sequence. The rules come from the [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#replay-and-shrinking).

## Replay a failure

Every law execution has a seed. The library selects actions and input from it. A failed law shows its seed in the first line of the failure text and in a replay line:

```text
FAILED balance_never_negative (check), seed 48213, 17 runs
  balance is -1
  1. withdraw(amount: 101)
  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative
```

Set `LEXLEGIS_SEED` to that seed to run the same sequences again. With the command:

```sh
LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative
```

With each runner alone:

```sh
LEXLEGIS_SEED=48213 node --test laws/wallet.test.ts
LEXLEGIS_SEED=48213 npx vitest run laws/wallet.test.ts
```

The same seed gives the same steps under node:test and under Vitest, and on Node.js 22, 24 and 26. A replay runs the whole execution again: the same search in the same order, then the same repeat and shrinking. So the reason, the message, the steps and `runs` are the same.

The seed is a whole number from 0 to 9223372036854775807, in ASCII digits. Leading zeros are valid. Any other value, also an empty value, is a configuration error, and no law runs. Without `LEXLEGIS_SEED`, each law takes a new seed.

When `LEXLEGIS_SEED` is set, every law uses that value, each in its own random stream. A filter such as `--law`, `--test-name-pattern` or Vitest `-t`, another file order or another law order does not change the sequences of a law. Laws that share stored state are not part of this promise.

A developer who leaves `LEXLEGIS_SEED` set tests the same sequences each time. Remove it after the fix, so that the search tries new sequences again.

After a fix, a replay of the seed tests the corrected code. The sequences can then differ from before.

## What stops a seed from repeating a failure

A seed gives the same result only while the law and application code, the lexlegis version, `runs()`, `maxActions()` and the starting state of each run stay the same.

- A choice function must return its entries in a stable order, because the library records a choice as a position in the list. A database query needs an explicit `ORDER BY`.
- `Math.random()`, `Date.now()`, `new Date()`, `performance.now()` and `crypto.randomUUID()` in application code can break replay. They are safe only when their result feeds a choice list by position, for example an ID that a later step selects with `Gen.choice(() => ids)`.
- A promise or a timer that the application starts and does not await can change state between steps, so the repeat can differ. The library awaits each call before it draws again, so the time that an awaited call takes does not change the draws.
- State that lives outside `given`, such as a module variable, a cache or the call count of a Vitest mock, carries over between runs. It can make a failure not repeat. Reset it in `beforeRun` and `afterRun`.

## Copy a large seed as text

A seed above 2^53 must be copied as text. In JavaScript, `JSON.parse` turns a large number into a different number, so the seed of the JSON report must not be read with a plain `JSON.parse`. The report guide shows how to read it exactly. Records store the seed as a decimal string.

## How shrinking works

After a failure with reason `check` or `error`, the library first runs the original steps once more. This is the repeat. If the repeat does not give the same failure, the law still fails, with the original steps, and the message ends with `the failure did not repeat, so these are the original steps`. Look for hidden state or randomness.

If the repeat gives the same failure, the library shortens the sequence with three passes, in this order, with no random choice:

1. Remove blocks of steps, large blocks first.
2. Make each value smaller: an integer moves towards zero, or towards the bound nearest to zero, on the same side. A boolean becomes `false`. A string becomes shorter, by whole code points. A choice moves to an earlier position.
3. Lower two integers by the same amount, each towards its own target.

It repeats the passes until one full round changes nothing. It keeps a shorter or smaller sequence only if it gives the same failure: the same reason and, for `error`, the same error type. The error type is the list of constructor names of the thrown value and of its `cause` chain. A value that is not an `Error` is named by its `typeof`. The message can differ. The reported reason, message and steps all come from one run that the library saw fail.

Each candidate is a valid run. The library evaluates conditions and choice lists again, and skips a step whose action is not available or whose position is not in the list. A skipped step is not reported.

The library starts at most 1000 candidate runs after the repeat. Then it reports the smallest sequence that it saw fail. The limit counts runs, not time, so a replay gives the same result. The result is not always the shortest possible sequence.

`runs` counts the search runs, the repeat and each candidate that started. A candidate that is the same as one that already ran does not run again and is not counted.

Every repeat and candidate is a full run, with both hooks, `given` and the checks. Shrinking calls a faulty application up to 1001 more times, so an effect that a reset cannot undo happens again. A hook failure or a configuration error in a repeat or a candidate stops shrinking. The output then shows the error first, then the best failure so far and its seed.

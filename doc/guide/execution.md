# How laws run

This guide says how the library runs a law: the search, rejections, errors, what counts as a verification, and the limits of the search. [`laws.md`](laws.md) says how to declare a law.

## The search

A law runs many runs. Each run uses a new law object from the factory:

1. The library calls `given()`, then `actions()`, then `rejections()`, then `check(c)`.
2. Then, up to `maxActions()` times, it finds the available actions, selects one with equal chance, draws its inputs, calls it, and calls `check(c)` again.

A run ends early when no action is available. The search stops at the first failure.

The defaults are 500 runs of 20 steps. Change them with `override`:

```ts
override runs() { return 200; }
override maxActions() { return 10; }
```

The library reads both limits once, when the test starts, from a law object on which `given()` did not run. A field that `given()` sets has no effect on them.

## A pass is not proof

A passed law means only that the search found no failure. Keep these limits in mind:

- With the defaults, a law can run 500 setups, 10000 action calls and 10500 checks before any shrinking.
- There is no time limit for one law. The `lexlegis` command stops the whole runner after `--timeout` seconds, 600 by default. A law that runs longer than 10 minutes needs a higher `--timeout`.
- Actions have real effects. Use state that you can throw away, such as a test database. Generated strings can hold control characters and NUL.
- `lawTest` calls the factory twice outside the runs, so the factory must have no side effect.
- There are no action weights and no custom generators. A low limit can hide a fault, or can make an action vacuous (never accepted).
- A computed list must return its entries in a stable order, or a seed does not repeat the sequence.

## Rejections

`rejections()` lists the error classes that are correct behavior of an action, for example a refused withdrawal. When an action throws an instance of one of them, the step is rejected, the run continues, and `check` runs. A rejected step counts toward `maxActions()`.

The library matches only with `instanceof`:

- It does not follow `cause`. An error whose `cause` is a rejection is not a rejection.
- It does not look inside the `errors` of an `AggregateError`.
- A thrown value that is not an object, such as a string, is never a rejection.
- Two loaded copies of one error class do not match each other. For example, the ES module copy and the CommonJS copy of one package are two classes.

A rejection counts only when an action throws it. The same error from `given()` or `check()` fails the law with reason `error`.

## Errors

Any other value that an action, `given()`, `actions()`, a condition, a computed list or `check()` throws fails the law with reason `error`. The message names the source and the value, for example `action "explode": Error: boom`. A value that is not an `Error` is shown with its type, for example `action "explode": string: boom`. An `AssertionError` from an action is reason `error` too: only a check can fail a verification.

## Failures outside the law

The library sees only the promises that it awaits. An action must return or await every promise that it starts.

- A timer, or a promise that an action does not return, that throws later is outside the law. The library does not see it, and the law can still pass. The runner reports the error, and the `lexlegis` command exits with code 2.
- `process.exit()` in an action ends the test process under node:test. The law writes no result, and the `lexlegis` command exits with code 2. Under Vitest, `process.exit()` throws, so the law fails with reason `error`.
- A promise that never settles makes the law wait. The `lexlegis` command stops it after its time limit and exits with code 2. Under a plain `node --test` or `vitest run`, the law can hang. Set a time limit on the CI job when a plain runner runs your laws.

## What a verification is

A check must verify something, or the law fails as vacuous. These count as verifications:

| In `check` | node:test | Vitest |
| --- | --- | --- |
| `c.verify(true, message)` | Passed verification | Passed verification |
| `c.verify(false, message)` | Failed verification. The check runs to its end | The same |
| A thrown error whose `name` is `AssertionError`, for example from `node:assert`, `expect` or `chai` | Failed verification | Failed verification |
| A passing `node:assert` call | Not a verification | Not a verification |
| A passing `expect` call, also in a helper function that the check calls | Not available | Passed verification |

- `c.verify` needs `true` or `false`. Any other value, such as a promise from a missing `await`, is a configuration error.
- If several verifications fail in one check, the message is the first one.
- If a check throws any other value, the law fails with reason `error`, also after a failed `c.verify`.
- A `c.verify` call after the check settled, for example in a timer, does not count.
- A law that uses only `expect` passes under Vitest, but is vacuous under node:test. Use `c.verify` if the law must run under both runners.
- Under Vitest, only `expect` calls inside `check` count. Calls in `given()` or in an action do not.
- Do not use `expect.soft`, `expect.assertions` or `expect.hasAssertions` in a law. The library cannot see them. A failed `expect.soft` fails the test, and the `lexlegis` command exits with code 2.
- Under Vitest, a law never runs at the same time as another test of its file, also in a `describe.concurrent` block or with `sequence.concurrent`. Vitest keeps one `expect` count for tests that run at the same time, so a law could count a verification of another test.

## Vacuous laws

After the last search run, the library fails the law as vacuous when the search tested too little:

- An action was never accepted. The message says for each one if it was never available (check its condition and its choice functions), never selected (raise `runs()` or `maxActions()`) or always rejected (check its inputs, its condition and `rejections()`).
- No check verified anything in any run. Call `c.verify` in `check`.

A check that verifies only in some runs or states is not vacuous.

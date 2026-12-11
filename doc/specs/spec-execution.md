# Execution PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Checked against specification 0.1 on 2026-12-10. Nothing is built against this PRD yet. A skeleton engine exists in `src/`, but this document describes the target behavior, not the skeleton. "APV" means "assumption pending validation": a behavior that neither the specification nor an accepted ADR fixes, and that the owner has not yet accepted.

Prefix: `EX`

## Problem and goal

A TypeScript or JavaScript developer who [declares a law](spec-law-authoring.md) does not choose the calls. Without a search, the developer tests only the orders and values that they thought of. The library must choose the calls, give them input that reaches edge cases, check the rules between them, and say when it tested nothing.

Goal: a developer runs a law with no tuning, under node:test or under Vitest, and the library searches many call sequences for a failure. The developer can trade search size against time. Coding agents are secondary users. They need limits that they can read in code and failure messages that say what to fix.

A passed law means only that the library [found no failure](https://github.com/quodlex/lexlegis-spec/blob/main/doc/adr/0002-search-for-counterexamples-not-proof.md).

Success criteria:

- The five behavior cases of this document (Rejected action, No verification, Late verification, Unexpected error, Check after rejection) give their expected results under node:test and under Vitest.
- A law with an action that no run accepts does not pass. A law whose checks verify nothing does not pass.
- A thrown value of any type, also one that is not an `Error`, gives a failed law with a message, and never a pass.

## Scope

### In and out

| Topic | In this document | Where else | Priority |
|---|---|---|---|
| Generators and their values | Yes | | Must |
| Action selection, conditions and computed choice lists at run time, run loop, check timing, fresh setup, early end | Yes | | Must |
| Limits `runs` and `maxActions`, defaults | Yes | | Must |
| Rejections, unexpected errors (reason `error`), thrown values that are not an `Error` | Yes | | Must |
| Run behavior after errors outside the awaited promise, a forced exit, a promise that never settles | Yes | Exit codes and the time limit: [`spec-reporting.md`](spec-reporting.md) | Must |
| What a verification is under each runner, vacuous laws | Yes | | Must |
| Guide text that defines a verification (EX-9, Specification Execution 7) | Yes | | Must |
| Guide text on `node:assert`, `expect.soft`, `AggregateError` and errors outside the awaited promise (EX-6, EX-8, EX-9) | Yes | | Must |
| Other guide points on the bounds of the search (EX-12) | Yes | | Could |
| Law declaration, `action`, `when`, `Gen.choice` signatures, law names, declaration identity, wrong generator arguments, limits and rejections of the wrong form, every configuration error and its message, also a wrong use of the library that a run finds | No | [`spec-law-authoring.md`](spec-law-authoring.md) | |
| `beforeRun`, `afterRun`, hook failures, stop file | No | [`spec-reset.md`](spec-reset.md) | |
| Seed variable, determinism, repeat, shrinking, error type | No | [`spec-replay-shrinking.md`](spec-replay-shrinking.md) | |
| Report, JSON (also input values that JSON cannot hold), records, exit codes, command, time limit of the command, wallet case, duplicate law names | No | [`spec-reporting.md`](spec-reporting.md) | |
| Database adapter | No | [`spec-database-adapter.md`](spec-database-adapter.md) | |
| Approval of changes to `laws/` | No | [`spec-law-protection.md`](spec-law-protection.md) | |
| Concurrent actions, solvers, mutation testing, shared engine | No | [Outside version 0.1](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#outside-version-01) | |

Version 0.1 also has none of these:

- Action weights or a promised frequency.
- Custom generators or generator parameters ([ADR 0001](../adr/0001-public-api.md)).
- A timeout for each law, or parallel runs inside a law. The command has one time limit for the whole runner ([ADR 0005](../adr/0005-time-limit.md), [RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)).
- Coverage statistics or stack traces in reports.
- Limits from the command line or the environment.

If time is short, cut EX-12 first. The guide criteria of EX-6, EX-8 and EX-9 are not part of the cut.

## Terms and public API

The [specification terms](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#terms) apply. This document adds these terms.

| Term | Meaning |
|---|---|
| Step | One selected action call in a run |
| Settle | A promise settles when it fulfills or rejects. A value that is not a promise settles at once |
| Thrown value | A value that a call throws, or the reason of a promise that the call returns and that rejects. It can be any JavaScript value, also `undefined` |
| Accepted | The call of a step settled without a thrown value |
| Rejected | The call of a step gave a thrown value that is a rejection |
| Available | The condition of the action is `true`, and each of its choice lists has an entry |
| Special value | An integer bound, or zero if the range contains it |
| Verification | A call of `c.verify`, a thrown `AssertionError` in a check, or, under Vitest, an `expect` call in a check ([ADR 0003](../adr/0003-verification.md)) |
| Source | The part of the law that gave a thrown value: `setup`, `actions`, `condition "<action>"`, `choice "<action>"`, `action "<action>"` or `check` |

The signatures are in [ADR 0001](../adr/0001-public-api.md). The value and draw rules are in [ADR 0002](../adr/0002-own-generation-and-shrinking.md). The verification and error rules are in [ADR 0003](../adr/0003-verification.md). All three are accepted, with the amendments of 2026-12-10.

This document covers `Gen.int`, `Gen.bool`, `Gen.string`, `Gen.choice`, `C` and its method `verify`, and the optional `Law` methods `rejections()`, `runs()` and `maxActions()`.

```ts
class TransferLaw extends Law {
  // given(), actions() as in spec-law-authoring.md

  check(c: C) {
    c.verify(this.bank.total() === 100, `total is ${this.bank.total()}`);
  }

  override rejections() { return [InsufficientFunds, ValidationError]; }
  override runs() { return 200; }
  override maxActions() { return 10; }
}
```

## Requirements

The specification sections [Execution](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#execution) and [Input generation](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#input-generation) hold the rules. The stories add the TypeScript behavior. Behavior that neither the specification nor an accepted ADR fixes is APV.

"Run" means a run of the search. A "configuration error" has the form that [LA-12](spec-law-authoring.md#la-12-explain-a-wrong-declaration) defines, and the law is never passed. A wrong use of the library that a run finds is a configuration error, not reason `error` ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)). [`spec-law-authoring.md`](spec-law-authoring.md) owns each of these rules. This document refers to them. The reason, message and steps of a law are read from its record and its report text, which [`spec-reporting.md`](spec-reporting.md) defines.

A criterion that names no runner holds under node:test and under Vitest, through `lawTest` of `@quodlex/lexlegis/node` and of `@quodlex/lexlegis/vitest`. The behavior cases and every criterion that names a runner need an integration test under that runner ([testing rules](../rules/testing.md)).

### EX-1 Generate input

As a developer, I want input of the declared type and range, so that my action gets only values that I asked for.

- Given `Gen.int(min, max)`, when a law runs, then each value is a `number` that is a safe integer from `min` to `max`, both included. No value is `-0`.
- Given `min` equals `max`, when a law runs, then each value is that number.
- Given the range `Number.MIN_SAFE_INTEGER` to `Number.MAX_SAFE_INTEGER`, when a law runs, then generation throws nothing, each value is a safe integer, and the values include negative and positive numbers.
- Given `Gen.bool()`, a fixed seed and default limits, when a law runs, then the action gets `false` and `true`, and no other value.
- Given `Gen.string()`, when a law runs, then each value is a `string` of 0 to 32 code points (`[...value].length`). It has no lone surrogate, so `value.isWellFormed()` is `true`.
- Given `Gen.string()`, a fixed seed and default limits, when a law runs, then the values include the empty string, printable ASCII, a character outside ASCII, a character outside the Basic Multilingual Plane (APV) and a control character.
- Given `Gen.choice` with a fixed array, when a law runs, then each value is an entry of the array. An object entry is the same object (`Object.is` is `true`). Entries of any type, also `undefined`, `null` and functions, are allowed.
- Given the developer changes the array after the call of `Gen.choice`, then the generator still holds the entries from the time of the call (APV). The copy is shallow.
- Given an action with several inputs, when it is selected, then the library draws each input from its own generator, again for each step. The order is the key order of the `inputs` object, as `Object.keys` gives it. An integer-like key such as `"1"` therefore comes before other keys.
- Given an action with `inputs` `{}`, then the call gets the empty object `{}`.
- Given each step, then the call gets a new object of arguments. A change by the call to that object does not change the values in the steps.

Wrong generator arguments are configuration errors when the law creates the generator ([ADR 0001](../adr/0001-public-api.md)): a bound that is not a safe integer (also `NaN`, `Infinity`, `1.5` and a `bigint`), `min` above `max`, and an empty fixed array. [LA-3](spec-law-authoring.md#la-3-declare-generators) owns their criteria and tests. [LA-5](spec-law-authoring.md#la-5-use-values-from-the-setup-or-earlier-actions) covers `Gen.choice` with a function. EX-3 covers how the library calls that function in a run.

### EX-2 Try special values often

As a developer, I want bounds and zero to appear often, so that edge faults show without cases that I write by hand.

- Given `Gen.int(-1000000, 1000000)`, a fixed seed and default limits, when a law runs, then the action gets `-1000000`, `0`, `1000000` and also other values.
- Given a range without zero, when a law runs, then zero does not appear and both bounds do.
- Given a range where zero is a bound, then zero counts once in the set of special values.

The chance of a draw from the special values is 1 in 5 ([ADR 0002](../adr/0002-own-generation-and-shrinking.md)). It is a design choice that no measurement supports. The guide does not promise a rate.

### EX-3 Build sequences from available actions

As a developer, I want the library to choose the calls from the actions that are available at that moment, so that it tries orders that I missed and never calls an action in the wrong state.

- Given two actions that are always available, a fixed seed and default limits, when a law runs, then both orders occur. One action also occurs twice in a row.
- Given a step, then the library first calls the condition of each action, in declared order. For each action whose condition returned `true`, it then calls each choice function, in input order. An action with no condition counts as `true`.
- Given a step, then the library selects one available action with equal chance, and then draws its inputs. A choice input takes an entry of the list that the choice function returned at that step.
- Given an action that is not available at a step, then the library does not call it at that step, and does not call its choice functions if its condition is not `true`.
- Given a choice function returns an empty array, then the action is not available at that step. This is not a failure.
- Given no action is available, after the setup or after a step, then the run ends. This is not a failure, and the next run starts.
- Given a condition throws, then the law fails with reason `error` and source `condition "<action>"`. Given a choice function throws, then the law fails with reason `error` and source `choice "<action>"`.
- Given a condition returns a value other than `true` or `false`, or a choice function returns a value that is not an array, then the library evaluates no further condition or choice function at that step, and the run ends with a configuration error. [LA-4](spec-law-authoring.md#la-4-limit-when-an-action-is-available) and [LA-5](spec-law-authoring.md#la-5-use-values-from-the-setup-or-earlier-actions) own these rules and their messages ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).

### EX-4 Search many fresh runs and check after each call

As a developer, I want a default search with checks between calls, so that my first law does useful work and finds a rule that breaks for one moment.

- Given default limits and an action that is always available, when the law passes, then the search had 500 runs of 20 steps.
- Given each run, then the library calls the factory, `beforeRun`, `given`, `actions`, `rejections`, `check`, then up to `maxActions` times: evaluate conditions and choice lists, select, draw, call, `check`. Then it calls `afterRun`. [`spec-reset.md`](spec-reset.md) covers the two hooks.
- Given `given`, `check` or an action call returns a promise, then the library waits until it settles before the next call. Given the promise rejects, then its reason is the thrown value of that call.
- Given each run, then it uses a new law value from the factory. A field that an earlier run set is not visible.
- Given `lawTest`, then the factory call at registration and the factory call that reads the limits are not runs ([ADR 0001](../adr/0001-public-api.md)). Neither of these values runs `given`, an action or `check`.
- Given a run of three steps that does not fail, then `check` runs four times, each time with a new `C`.
- Given a check fails after the setup, then the law fails with reason `check` and no steps, and no action runs.
- Given a rule breaks after step 2 and a later step can repair it, then the law fails at step 2.
- Given a run fails, then the search starts no further run and takes no further step.
- Given two law files and the law of the first fails, then the law of the second still runs.
- Given an action call returns a value, then the library ignores the value.

A run takes `maxActions` steps unless it fails or no action is available ([ADR 0002](../adr/0002-own-generation-and-shrinking.md#runs)). The specification says "at most".

The library cannot reset module variables, singletons or stored data. The developer does this with hooks.

### EX-5 Change the limits

As a developer, I want to change the limits of a law, so that I can trade search size for time.

- Given an action that is always available, `runs()` 3 and `maxActions()` 2, when the law passes, then the search had 3 runs of 2 steps.
- Given a base class that overrides `runs()`, when the law class extends it and does not override `runs()`, then the law uses the value of the base class.
- Given `runs()` or `maxActions()` depends on a field that `given` sets, then the field has no effect. The library reads both limits once, from the factory value of [ADR 0001](../adr/0001-public-api.md) that is not a run.

There is no upper limit. A limit of the wrong form, a limit method that throws, and a factory that throws or returns a wrong value are configuration errors. [LA-10](spec-law-authoring.md#la-10-check-optional-methods-and-limits) and [LA-1](spec-law-authoring.md#la-1-declare-and-run-a-law) own them ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)). [HK-2](spec-reset.md#hk-2-clean-up-after-a-run-that-does-not-pass) owns which hooks run then.

### EX-6 Declare rejections

As a developer, I want to name the errors that are correct behavior, so that the search continues past them and still checks my rules.

- Given an action throws a value that is an `instanceof` an entry of `rejections()`, also an instance of a subclass of the entry, then the step is rejected, the run continues, and `check` runs.
- Given an action returns a promise that rejects with such a value, then the step is rejected in the same way.
- Given a rejected step, then it counts toward `maxActions`.
- Given a law without `rejections()`, then no thrown value is a rejection.
- Given a thrown value that is not an object, for example a string, then it is never a rejection.
- Given a thrown error whose `cause` is an instance of an entry, and that is not an instance of an entry itself, then the step is not a rejection. The law fails with reason `error`.
- Given a thrown `AggregateError` that holds an instance of an entry in `errors`, and `AggregateError` is not an entry, then the step is not a rejection ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given an entry with a `Symbol.hasInstance` method that throws while the library matches a thrown value of an action, then the law fails with reason `error` and source `action "<action>"`. The step stays in the steps with `rejected` `false`. `check` does not run after it (APV).
- Given `given` or `check` throws an instance of an entry, then the law fails with reason `error`.
- Given the behavior case [Check after rejection](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under node:test and under Vitest, then the law is `failed` with reason `check` and one step `break` with `rejected` `true`. When the command runs it with each runner, then the exit code is 1.
- Given the guide `doc/guide/execution.md` (APV path), then it states that the library matches only with `instanceof`, and follows neither `cause` nor the `errors` of an `AggregateError`. It states that two loaded copies of one error class, for example an ES module copy and a CommonJS copy of one package, do not match each other.

The library calls `rejections()` once in each run, after `actions` and before the first `check` (APV). A `rejections()` that throws, an entry that is not a constructor and the entry `Error` itself are configuration errors that [LA-10](spec-law-authoring.md#la-10-check-optional-methods-and-limits) owns ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).

### EX-7 Fail on an unexpected error

As a developer, I want any other thrown value to fail the law with its source, so that I can find the fault.

- Given an action throws a value that is not a rejection, then the law fails with reason `error` and the search stops. `check` does not run after that step. The step stays in the steps with `rejected` `false`.
- Given an action throws an error with `name` `AssertionError`, for example from `node:assert` or `expect`, then the law fails with reason `error`. Only a check can fail a verification ([ADR 0003](../adr/0003-verification.md)).
- Given the thrown value is from `given`, then the law fails with reason `error` and no steps.
- Given `actions` throws, then the law fails with reason `error`, source `actions`, and no steps.
- Given the action `explode` throws `new Error('boom')`, then the message is `action "explode": Error: boom`.
- Given a thrown value that is an `Error`, then the message is `<source>: <class>: <message>`, where `<class>` is the name of its constructor, or `Error` if the constructor has no name (APV).
- Given a thrown value that is not an `Error`, then the message is `<source>: <type>: <text>`, where `<type>` is the result of `typeof` and `<text>` is `String(value)` (APV). `throw 'boom'` in `explode` gives `action "explode": string: boom`. `throw null` gives `action "explode": object: null`. `Promise.reject()` gives `action "explode": undefined: undefined`.
- Given the library cannot make the text of a thrown value, for example because `String(value)` throws for `Object.create(null)` or the `message` getter throws, then the message is `<source>: <type>: (value cannot be shown)` (APV). The reason and the steps do not change.
- Given the behavior case [Unexpected error](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under node:test and under Vitest, then the law is `failed` with reason `error` and one step `explode`. When the command runs it with each runner, then the exit code is 1.

### EX-8 Keep failures inside the law

As a developer, I want a thrown value or an early end to fail only the law, so that I get its steps and the other laws still run, and so that a fault that the library cannot see never gives a green build.

The library sees only what the promises that it awaits give. Code that the application starts and does not return, for example in a timer or in a promise that the action does not return or await, runs outside the run. The [language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits) of the specification allow this, and [ADR 0003](../adr/0003-verification.md) and [ADR 0004](../adr/0004-command-runners-discovery.md) record it. The exit codes are owned by [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run), and the time limit of the command by [RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command).

- Given a check calls `c.verify(false, ...)` and then throws a value that is not an `AssertionError`, then the law fails with reason `error` ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a law that fails with reason `error`, and a second law file, then the second law still runs.
- Given an action starts a timer that throws, or a promise that it does not return and that rejects, and the law otherwise passes, when the law runs under node:test and under Vitest, then the library does not see the thrown value, and the law record does not show it. [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) owns the exit code 2 that follows.
- Given an action calls `process.exit(0)`, when the law runs under node:test, then no final record is written. Under Vitest, `process.exit` throws, so the law fails with reason `error` (APV). [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) owns the exit code of each runner.
- Given an action returns a promise that never settles, when the law runs under node:test and under Vitest, then the library waits. `lawTest` sets no time limit of its own, and under Vitest its test timeout stays 0 ([ADR 0004](../adr/0004-command-runners-discovery.md), [ADR 0005](../adr/0005-time-limit.md)). Under the command, the time limit of [RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command) stops the runner and gives exit code 2. Under a plain runner, the law hangs (documented limit).
- Given an action returns a promise that never settles and nothing else keeps the process alive, when the command runs the law under node:test, then the command exits with 2. When the command runs it under Vitest, then the command exits with 2 (APV: not yet tried).
- Given the guide `doc/guide/execution.md` (APV path), then it states that an action must return or await every promise that it starts, and that a thrown value outside the awaited promise or a forced exit under node:test gives exit code 2 under the command. It states that the command stops a law that hangs after its time limit (`--timeout`, 600 seconds by default, [ADR 0005](../adr/0005-time-limit.md)), and that a law can hang under a plain runner. It says to set a time limit on the CI job when a plain runner runs the laws.

### EX-9 Say what a verification is under each runner

As a developer, I want a clear rule for what counts as a verification under my runner, so that my check works with plain code and with the assertions that I already use.

Under both runners:

- Given `c.verify(true, 'total')`, then a verification is recorded and nothing fails.
- Given `c.verify(false, 'balance is -1')`, then the check continues to its end, and the law fails with reason `check` after `check` settles. The message is `balance is -1`.
- Given several failed verifications in one check, then the message is the message of the first one.
- Given a check throws an error with `name` `AssertionError`, also from an `async` check that rejects, then the law fails with reason `check`. The message is the `message` of the error. If that message is empty, the message is `check failed` (APV).
- Given a check throws an object that is not an `Error` but has `name` `AssertionError`, then it counts as a failed verification ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a check throws any other value, then the law fails with reason `error`, source `check`.
- Given `c.verify` gets a first argument that is not `true` or `false`, then it is a configuration error, not a verification. [LA-12](spec-law-authoring.md#la-12-explain-a-wrong-declaration) owns this rule and its message ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a check calls `c.verify` only after the check has settled, for example in a timer, then the call does not count and the library cannot report it (APV). A law with no other verification is vacuous.
- Given a passing `node:assert` call in a check and no other verification, then it verifies nothing. A failing one fails the law with reason `check`.

Under node:test:

- Given a check that uses only passing `node:assert` calls, when the law runs under node:test, then the law fails with reason `vacuous`. The message says to use `c.verify`, and that a passing `node:assert` call is not a verification.

Under Vitest:

- Given a check that uses only passing `expect` calls, when the law runs under Vitest, then the law passes. Each `expect` call counts, also one in a helper function that the check calls.
- Given a failing `expect` call in a check, when the law runs under Vitest, then the law fails with reason `check` and the message of the `expect` error.
- Given `expect` calls only in `given` or an action, and none in `check`, when the law runs under Vitest, then they are not verifications. The library reads the count of Vitest only just before and just after each check.
- Given a failing `expect.soft` call in a check, and the law otherwise passes, when the command runs it under Vitest, then Vitest fails the test and the command exits with 2 ([ADR 0003](../adr/0003-verification.md), [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)).
- Given the guide `doc/guide/execution.md` (APV path), then it states what a verification is under each runner, with the `c.verify`, `node:assert`, `expect` and `chai` forms. It states that a law that uses only `expect` passes under Vitest but is vacuous under node:test. It states that `expect.soft`, `expect.assertions` and `expect.hasAssertions` must not be used in a law ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)). This is Must, because the specification says that a library which defines its own verification must document it.

### EX-10 Fail a law that never accepts an action

As a developer or a coding agent, I want an untested action to fail the law, so that I do not trust a pass that tested nothing.

- Given an action that is rejected at each of its steps, when all runs pass, then the law fails with reason `vacuous` and `steps` is empty.
- Given an action that is never available, or available but never selected, then the law fails with reason `vacuous`.
- Given no action is ever available, then the message names all actions.
- Given an action that is accepted once in all runs, then it is not vacuous.
- Given several such actions, then the message names each one in declared order, and says `never available`, `never selected` or `always rejected`. For a rejected action it gives the class and message of one rejection, in the form of EX-7.
- Given a vacuous action, then the message also says what to do for its cause (APV text). For `never available` it says to check the condition and the choice functions. For `never selected` it says to raise `runs()` or `maxActions()`. For `always rejected` it says to check the inputs, the condition and `rejections()`.
- Given a check failure or an error in any run, then the law reports that reason, not `vacuous`.
- Given the behavior case [Rejected action](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under node:test and under Vitest, then the law is `failed`, reason `vacuous`, `steps` empty. When the command runs it with each runner, then the exit code is 1.

### EX-11 Fail a law that verifies nothing

As a developer, I want a law with an empty check to fail, so that a forgotten verification is not a pass.

- Given no check verifies anything in any run, when all runs pass, then the law fails with reason `vacuous` and `steps` is empty. The message says to use `c.verify`.
- Given a check that verifies only in some runs or states, then the law is not vacuous.
- Given the behavior case [Late verification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under node:test and under Vitest, then the law passes. When the command runs it with each runner, then the exit code is 0.
- Given the behavior case [No verification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under node:test and under Vitest, then the law is `failed`, reason `vacuous`. When the command runs it with each runner, then the exit code is 1.
- Given a vacuous action and no verification, then the message names both.

The library judges vacuity once for the law, after the last search run. It does not repeat or shrink a vacuous failure.

### EX-12 Know the limits of the search

As a developer, I want the guide to state the limits of the search, so that I do not read a pass as proof.

- Given `doc/guide/execution.md` (APV path), then it states that a pass is not proof. It states the default limits, how to change them with `override`, and when a run ends early.
- It states that the defaults can mean 500 setups, 10000 action calls and 10500 checks before shrinking, that there is no timeout for each law, and that a law that runs for more than 10 minutes needs `--timeout` under the command ([ADR 0005](../adr/0005-time-limit.md)).
- It states that actions have real effects, so laws must use disposable state, and that the factory must have no side effect, because `lawTest` calls it twice outside the runs.
- It states that there are no weights and no custom generators, and that a low limit can hide a fault or make an action vacuous.
- It states that a choice function must return its entries in a stable order, or a seed does not repeat the sequence.
- It keeps the guide text of EX-6, EX-8 and EX-9. That text is not part of the cuttable points.
- Given a fixed seed and a law that fails only at step 3, when `maxActions()` is 2, then it passes. When `maxActions()` is 20, it fails.

## Non-functional requirements

- Performance: no target. Nothing is measured. Draws use `BigInt`, which is slower than `number` arithmetic ([ADR 0002](../adr/0002-own-generation-and-shrinking.md)). The specification [open question](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#open-questions) on speed stays open.
- Reliability: EX-8, EX-9, EX-10 and EX-11 guard against a false pass. A fault that the library cannot see gives exit code 2 under the command, never 0.
- Security: input goes only to the code of the developer. Generated strings hold control characters, so a law can send them to a real system. Use disposable state.
- Privacy: this feature stores and sends no data. [`spec-reporting.md`](spec-reporting.md) covers secrets in reports.
- Scale: one run at a time for each law. Under the command, one law file at a time ([ADR 0004](../adr/0004-command-runners-discovery.md)).
- Boundaries: the core imports no test runner, database code or framework. The Vitest entry point passes the core a function that returns `expect.getState().assertionCalls`. The node:test entry point passes none. The random source is passed as an argument. There are no mutable module variables. No runtime dependency ([architecture rules](../rules/architecture.md)).
- Observability: the messages of EX-3, EX-7, EX-9, EX-10 and EX-11.
- Rollout: a new package with no users to move. A later change of draws or chances changes what a seed gives, and the release notes must say so.
- Platforms: Node.js 22.18 or later, with CI on Node.js 22, 24 and 26. Vitest 5 or later. Node.js and npm run only in Docker in this project.

## UX

The interface is TypeScript or JavaScript code and the output of node:test, Vitest and the `lexlegis` command. There is no graphical interface, so screen layout and design system rules do not apply.

- First use: write a law and run it. No configuration is needed.
- Empty states: no available action (EX-3, EX-10), no verification (EX-11).
- Errors: each message names the source or the action, and says what to do for a vacuous law. The messages for a wrong condition, a wrong choice function and a wrong `c.verify` argument are configuration errors of [LA-12](spec-law-authoring.md#la-12-explain-a-wrong-declaration). No message depends on color.
- Waiting: version 0.1 shows no progress.

## Documentation deliverables

| Page | Content | Stories |
|---|---|---|
| `doc/guide/execution.md` (APV path) | What a verification is under each runner; rejection matching; errors outside the awaited promise, forced exits and hangs; the bounds of the search | EX-6, EX-8, EX-9, EX-12 |

The page goes in the [documentation index](../documentation_index.md).

## Stakeholders and acceptance

The project owner is author, engineer and the only sign-off. Acceptance needs all of these:

- Each story has a passing integration test. A criterion that names a runner has one under that runner.
- The five behavior cases pass under node:test and under Vitest, with exit code assertions after the command of [`spec-reporting.md`](spec-reporting.md) exists.

## Dependencies on other PRDs

The plan orders the work. These points affect it:

- Tests need a fixed seed. The minimum read of `LEXLEGIS_SEED` comes first. [`spec-replay-shrinking.md`](spec-replay-shrinking.md) owns its validation.
- Criteria on reason, message and steps need the record that `lawTest` writes. [`spec-reporting.md`](spec-reporting.md) owns it. Criteria on exit codes need the command.
- The hook order of EX-4 and the factory criterion of EX-5 need the hooks of [`spec-reset.md`](spec-reset.md).

## Traceability to the specification

| Specification requirement or case | Story |
|---|---|
| `runs`, `maxActions` | EX-5. A limit below 1: [LA-10](spec-law-authoring.md#la-10-check-optional-methods-and-limits) |
| `rejections` | EX-6 |
| `Gen.*`, input generation | EX-1, EX-2 |
| Execution 1 and 2 | EX-4 |
| Execution 3 | EX-6 |
| Execution 4 | EX-7, EX-8 |
| Execution 5 | EX-10 |
| Execution 6 | EX-4, EX-5 |
| Execution 7, verification definition | EX-9, EX-11 |
| Execution 8 | EX-3, EX-4 |
| Language limits: errors outside the call, forced exit, timeout | EX-8 |
| Cases Rejected action, Check after rejection, Unexpected error, No verification, Late verification | EX-10, EX-6, EX-7, EX-11, EX-11 |

## Assumptions and open items

Decided by the specification: the four generators, more frequent special values, a fresh setup, check timing, rejection handling, vacuity, stop at the first failure, and defaults of 500 runs and 20 actions.

Decided by ADRs 0001 to 0005 and the amendments of 2026-12-10: the package and entry points, `instanceof` matching without `cause` or `AggregateError.errors`, the draw rules, a run of `maxActions` steps unless it fails or no action is available, what a verification is under each runner, the factory calls of `lawTest`, configuration errors for each wrong use of the library, and the time limit of the command.

Settled here on best practice, all APV until the owner accepts them:

1. Rejected steps count toward `maxActions`. Limits have no upper bound.
2. `rejections()` is read once in each run, after `actions`.
3. The message forms of EX-7, and `check failed` for an `AssertionError` with no message.
4. `Gen.choice` copies a fixed array when the law calls it.
5. The guide path is `doc/guide/execution.md`.
6. `Gen.string` can give a character outside the Basic Multilingual Plane and NUL. Some databases refuse NUL in text, and a developer has no generator setting to remove it.
7. Under Vitest, `process.exit` in an action throws, so the law fails with reason `error` (EX-8, as [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) states).

Closed items. The text above follows each decision:

1. A condition that does not return `true` or `false`, or a choice function that does not return an array: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). Each is a configuration error, not reason `error`. [LA-4](spec-law-authoring.md#la-4-limit-when-an-action-is-available) and [LA-5](spec-law-authoring.md#la-5-use-values-from-the-setup-or-earlier-actions) own them.
2. The factory, `runs()`, `maxActions()` or `rejections()` that throws, and a wrong `rejections()` entry or `Error` itself: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). Each is a configuration error. [LA-1](spec-law-authoring.md#la-1-declare-and-run-a-law) and [LA-10](spec-law-authoring.md#la-10-check-optional-methods-and-limits) own them.
3. `AggregateError`: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). The library does not look inside its `errors` (EX-6).
4. An `AssertionError` that is not an `instanceof Error`: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). Any thrown object whose `name` is `AssertionError` counts (EX-9). A thrown value that is not an `AssertionError` wins over an earlier `c.verify(false, ...)` in the same check (EX-8).
5. A `c.verify` argument other than `true` or `false`: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). It is a configuration error that [LA-12](spec-law-authoring.md#la-12-explain-a-wrong-declaration) owns.
6. A law that never settles: decided in [ADR 0005](../adr/0005-time-limit.md). The command has `--timeout=<seconds>`, 600 by default, and exits with 2 when it is reached ([RP-13](spec-reporting.md#rp-13-limit-the-time-of-the-command)). Under a plain runner, a hang stays a documented limit.
8. `expect.assertions` and `expect.hasAssertions`: decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10). The guide says not to use them (EX-9).

Still open:

7. Documented limit ([Language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits), shared with [`spec-reporting.md`](spec-reporting.md)). A thrown value outside the awaited promise, `process.exit` under node:test or an end of the process cannot give a `failed` law with steps. Under the command the result is exit code 2. The guide must state this.
9. Open question of the specification: is 500 runs of 20 actions fast enough with a real database? It stays open until someone measures it.

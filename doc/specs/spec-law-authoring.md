# Law authoring PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Nothing is built yet against this PRD. A skeleton engine exists in `src/`, but this document describes the target behavior, not the skeleton. "APV" means "assumption pending validation". A criterion marked APV is the recommended answer, and the owner can still change it.

Read first: [ADR 0001](../adr/0001-public-api.md) (API, entry points and name rule), [ADR 0002](../adr/0002-own-generation-and-shrinking.md) (generators and runs), [ADR 0003](../adr/0003-verification.md) (checks and failures), [ADR 0004](../adr/0004-command-runners-discovery.md) (command, runners and discovery), [ADR 0005](../adr/0005-time-limit.md) (time limit of the command). All five are accepted, with the amendments of 2026-12-10 to ADR 0002, 0003 and 0004.

Prefix: `LA`

## Problem and goal

A TypeScript or JavaScript developer has rules that must always hold, for example "a balance is never negative". An example test checks only the call sequences that the developer thought of. The developer needs to state the rule, the starting state and the possible calls, and to let the library choose the calls.

Goal: a developer declares a law as one class in a test file under `laws/`, registers it with one `lawTest` call, and runs it with node:test, Vitest or `npx --no -- lexlegis`. node:test and Vitest are equals: the same law gives the same name and the same declaration errors under each. Automated coding agents are secondary users. They need predictable names and errors that say what to fix.

Success criteria:

- The [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md) can be written with only the API in this document and the rejections of [EX-6](spec-execution.md#ex-6-declare-rejections), in TypeScript and in plain JavaScript, under each runner.
- A law that needs a value from an earlier action can be written with the same API.
- A wrong declaration that the library can see never gives a passed law, under either runner or the command.

## Scope

| Topic | In or out | Owner file | Priority |
| --- | --- | --- | --- |
| The `Law` class, the factory, setup, actions, inputs, `call` | In | this file | Must |
| Generators as declarations: their arguments and creation errors | In | this file | Must |
| Conditions (`when`), computed lists, values from earlier actions | In | this file | Must |
| Same declarations in every run | In | this file | Must |
| Law names | In | this file | Must |
| `lawTest` registration under node:test and Vitest | In | this file | Must |
| Discovery of law files in `laws/` | In | this file | Must |
| The form of optional methods, and limits that are not valid | In | this file | Must |
| Configuration errors of declarations and their messages, also a wrong use of the library that a run finds ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)) | In | this file | Must |
| Run loop, default limits, checks and verification, rejections, how generators draw values | Out | [`spec-execution.md`](spec-execution.md) | Must |
| `beforeRun` and `afterRun` behavior, also around a configuration error | Out | [`spec-reset.md`](spec-reset.md) | Must |
| Seeds, replay, shrinking | Out | [`spec-replay-shrinking.md`](spec-replay-shrinking.md) | Must |
| Report, JSON, exit codes, the command options, records, zero laws, skipped tests, duplicate law names | Out | [`spec-reporting.md`](spec-reporting.md) | Must |
| Database adapter | Out | [`spec-database-adapter.md`](spec-database-adapter.md) | Must |
| Approval of changes to `laws/` | Out | [`spec-law-protection.md`](spec-law-protection.md) | Must |
| Custom generators, weights, a name override, a second law directory, decorators or builders for declarations, runners other than node:test and Vitest | Out | none | Not in 0.1 |
| [Outside version 0.1](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#outside-version-01) | Out | none | Not in 0.1 |

## Terms and public API

The [specification terms](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#terms) apply. This document adds:

| Term | Meaning |
| --- | --- |
| Law class | A class that extends `Law` from `@quodlex/lexlegis` |
| Factory | The function that the developer gives to `lawTest`. It returns a new law object |
| Registration | The `lawTest` call while the runner loads the law file. It registers one test |
| Input | One named, generated value that the library passes to `call` |
| Fixed list | An array given to `Gen.choice` |
| Computed list | A function given to `Gen.choice` that returns an array |
| Available | The action can be selected for the next step |
| Law file | A file under `laws/` whose name ends in `.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs` |
| Configuration error | A wrong declaration. The law never counts as passed. Under the command, the law did not run, and the exit code is 2 |

[ADR 0001](../adr/0001-public-api.md) holds the signatures. This document uses:

| Name | Entry point | Purpose |
| --- | --- | --- |
| `Law` | `@quodlex/lexlegis` | Base class: `given()`, `actions()`, `check(c)`, and the optional `rejections()`, `runs()`, `maxActions()`, `beforeRun()`, `afterRun()` |
| `action(name, inputs, call)` | `@quodlex/lexlegis` | Declares one action. `inputs` maps each input name to a generator |
| `Action.when(cond)` | `@quodlex/lexlegis` | Declares availability |
| `Gen.int(min, max)`, `Gen.bool()`, `Gen.string()`, `Gen.choice(values)` | `@quodlex/lexlegis` | Generators |
| `lawTest(factory)` | `@quodlex/lexlegis/node`, `@quodlex/lexlegis/vitest` | Registers one test of that runner for the law |

The optional methods belong to other PRDs. This document owns only the check of their form (LA-10).

`Wallet` and `InvalidAmount` belong to the application:

```ts
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node'; // or '@quodlex/lexlegis/vitest'
import { InvalidAmount, Wallet } from '../src/wallet.ts';

class BalanceNeverNegativeLaw extends Law {
  wallet!: Wallet;

  given() {
    this.wallet = new Wallet(100);
  }

  actions() {
    const amount = { amount: Gen.int(-10, 200) };
    return [
      action('deposit', amount, ({ amount }) => this.wallet.deposit(amount)),
      action('withdraw', amount, ({ amount }) => this.wallet.withdraw(amount)),
    ];
  }

  check(c: C) {
    c.verify(this.wallet.balance >= 0, `balance is ${this.wallet.balance}`);
  }

  override rejections() {
    return [InvalidAmount];
  }
}

lawTest(() => new BalanceNeverNegativeLaw());
```

A value from an earlier action uses a computed list:

```ts
action('cancel', { id: Gen.choice(() => this.orderIds) }, ({ id }) => this.shop.cancel(id))
  .when(() => this.open);
```

## Requirements

The specification sections [Law](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#law) and [Shape](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#shape) define the rules. The stories add TypeScript and JavaScript behavior.

| Specification requirement | Stories |
| --- | --- |
| One setup, one or more actions, checks, written in the application language | LA-1, LA-2 |
| Shape: `Law`, `given`, `actions`, `action`, `when`, `check`, `Gen.*` | LA-1, LA-2, LA-3, LA-4 |
| Name derived from the name in code | LA-7 |
| Unique law name in the project | [RP-4](spec-reporting.md#rp-4-keep-law-names-unique) |
| Two actions with the same name, or no action, is a configuration error | LA-2 |
| A limit below 1 is a configuration error | LA-10 |
| Conditions, computed choice, empty list is unavailable, earlier values | LA-4, LA-5 |
| Same declarations in every run | LA-6 |
| Laws live in `laws/` | LA-9 |

### When the library validates

The library validates at three moments. Each criterion below belongs to one of them.

1. Registration. `lawTest` runs while the runner loads the law file. It checks that `factory` is a function, calls it once, checks the result and derives the law name. An error here makes `lawTest` throw, so the law file fails to load. The runner shows the message. Under the command, the exit code is 2 ([ADR 0004](../adr/0004-command-runners-discovery.md)).
2. Test start. When the test runs, the library calls the factory once more. It checks the result again, checks the form of every method (LA-10), and reads `runs()`, `maxActions()` and `rejections()`. This call is not a run. An error here is a configuration error, and no run starts.
3. Each run. The library calls the factory once for each run. In each run it calls `actions()` after `given()`, so an action can use the objects of that run. It checks the declarations after `given()` and before the first `check`, and compares them with the first run (LA-6). It calls `rejections()` once more in each run, after `actions()` ([EX-6](spec-execution.md#ex-6-declare-rejections)), and checks the result again. A condition, a computed list and each `c.verify` argument are checked each time the library evaluates them. There is no separate read of the declarations.

The library does not call `actions()` on the object of the registration call or of the test start call, because `given()` has not run on it.

A configuration error message starts with `lexlegis: configuration error:`. Under either runner without the command, the test of the law fails with this message. Under the command, the record of the law is `did not run` ([ADR 0004](../adr/0004-command-runners-discovery.md)).

This document owns all declaration errors, including those of the generators. A generator throws a configuration error when the code creates it ([ADR 0001](../adr/0001-public-api.md)). This configuration error keeps its kind wherever it is thrown: in the factory, in a class field initializer, in `given()`, in `actions()` or in a `call`. It never becomes reason `error` ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).

This document also owns each wrong use of the library that the library can see only during a run. The [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10) makes each one a configuration error, so the command exits with 2. They are: a condition that returns a value other than `true` or `false` (LA-4), a computed list that returns a value that is not an array (LA-5), a `c.verify` argument other than `true` or `false` (LA-12), a wrong factory result or a factory that throws (LA-1), `runs`, `maxActions` or `rejections` that throws or returns a wrong value (LA-10), and a generator error inside `actions` (LA-3). [`spec-execution.md`](spec-execution.md) owns the run behavior around them and refers to these stories.

### LA-1 Declare and run a law

As a developer, I want to declare a law as one class and register it with a factory. Then the library tests my rule, and I give no call order.

- Given a law class with `given`, `actions` and `check`, and a `lawTest` call with a factory, when the law runs under node:test, then the library calls the declared actions with generated input. The same is true under Vitest.
- Given the wallet law written in plain JavaScript in a `.test.mjs` file, when it runs under each runner, then the result is the same as for the TypeScript law.
- Given a factory that passes a dependency to the law constructor, when the law runs, then each run uses the dependency that the factory gave. The law needs no module variable.
- Given a TypeScript law class without one of the three required methods, when `tsc` checks it, then it fails with a compile error.
- Given a JavaScript law class without one of the three required methods, or with one that is not a function, when the test starts, then it is a configuration error that names the missing method.
- Given a factory that returns a value that is not an `instanceof Law`, when `lawTest` registers it, then it is a configuration error. This includes `undefined` and a promise, for example from an `async` factory, and the message says that the factory must return a law object and not a promise.
- Given a factory that returns an object of another class at test start or in a run than at registration, when the library checks it, then it is a configuration error ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a factory that returns the same object as an earlier call, when the library checks it, then it is a configuration error, because state would pass from one run to the next ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a factory that throws at registration, when the runner loads the file, then the file fails to load and the message of the error is shown. Given it throws at test start or in the call for a run, then it is a configuration error ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)). No repeat and no shrinking follow.
- Given a law, when it runs to the end under each runner, then the factory was called exactly twice more than the number of runs that the library started (once at registration, once at test start, once for each run).

The factory must have no side effect and must be cheap. The documentation must say so. How each run starts from new state is in [EX-4](spec-execution.md#ex-4-search-many-fresh-runs-and-check-after-each-call). The full [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md) is owned by [RP-2](spec-reporting.md#rp-2-get-a-trustworthy-pass-or-fail).

### LA-2 Declare actions and inputs

As a developer, I want to declare each call with its name and inputs. Then the library can call my application, and reports can name each value.

- Given `inputs` with several keys, when the library selects the action, then `call` receives one object with one value for each input name, and the library draws the values in the order of the keys.
- Given `inputs` is `{}`, when the library selects the action, then it calls `call` with `{}`.
- Given `call` returns a promise, when the library calls it, then it awaits the promise before the checks run. Given `call` returns any other value, then the library ignores the value.
- Given one generator object used for the inputs of two actions, as in the wallet law, when the law runs, then both actions are valid.
- Given a TypeScript `call` that reads an input name that `inputs` does not have, or uses a value with the wrong type, when `tsc` checks it, then it fails with a compile error.
- Given `actions()` returns an empty array, when the library validates, then it is a configuration error.
- Given `actions()` returns a value that is not an array, for example a promise from an `async actions()`, or an entry that `action` did not create, when the library validates, then it is a configuration error.
- Given two actions with the same name, or an action name that is not a non-empty string, when the library validates, then it is a configuration error.
- Given `call` is not a function, when the library validates, then it is a configuration error.
- Given `inputs` is not a plain object, for example `null`, an array or a `Map`, when the library validates, then it is a configuration error.
- Given an input value that is not a generator that `Gen` created, or an input key that is a symbol, when the library validates, then it is a configuration error ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).

The order of the inputs is the order of `Object.keys`. JavaScript puts keys that look like array indexes, such as `'2'`, before the other keys. The guide must say so.

### LA-3 Declare generators

As a developer, I want each generator to reject a wrong argument at once. Then I do not test a range that I did not mean.

- Given `Gen.int(min, max)` with `min` above `max`, or a bound that is not a safe integer (`NaN`, a fraction, `Infinity`, a value above `Number.MAX_SAFE_INTEGER`, a string or a `bigint`), when the code creates the generator, then it throws a configuration error that names both arguments.
- Given `Gen.int(5, 5)`, when the law runs, then the input is always 5.
- Given `Gen.choice` with a fixed empty array, when the code creates the generator, then it throws a configuration error.
- Given `Gen.choice` with an argument that is neither an array nor a function, for example a `Set` or a string, when the code creates the generator, then it throws a configuration error.
- Given a generator error in `actions()`, when the first run starts, then `beforeRun` and `given` have run, no action runs, and the result is a configuration error and not reason `error` ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a generator error in a class field initializer, when `lawTest` calls the factory at registration, then the file fails to load with the configuration error.

How the generators draw values is in [EX-1](spec-execution.md#ex-1-generate-input) and [ADR 0002](../adr/0002-own-generation-and-shrinking.md).

### LA-4 Limit when an action is available

As a developer, I want to declare when an action is available. Then the library wastes no steps on calls that make no sense.

- Given `when` returns `false`, when the library selects a step, then it does not call that action.
- Given the condition becomes `true` after an earlier action, when later steps run, then the library can select the action.
- Given an action without `when`, when the law runs, then it is available unless LA-5 says otherwise.
- Given a condition returns `false`, when the library selects a step, then it does not call a computed list of that action.
- Given `when` is called twice on one action, or with a value that is not a function, when the library validates, then it is a configuration error ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a condition returns a value other than `true` or `false`, for example a promise from an `async` function or the number `1`, when the library evaluates it under each runner, then it is a configuration error that names the action and says that a condition must return `true` or `false` synchronously ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)). This also refuses `() => this.items.length`, which JavaScript developers write often.
- Given the [Condition case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under each runner, then it passes (exit 0 with the command).

The library calls a condition with no `this`. A condition must be an arrow function or a bound function, must have no side effect and must be cheap, because the library calls it before each selection. A condition that throws fails the law with reason `error`, as [ADR 0003](../adr/0003-verification.md) defines. The case where no action is available is in [EX-3](spec-execution.md#ex-3-build-sequences-from-available-actions).

### LA-5 Use values from the setup or earlier actions

As a developer, I want inputs from values that exist. Then I can test calls on things that my application created.

- Given an action stores a value in a law field, when a later action takes a computed list of that field, then it gets a stored value.
- Given `given()` stores values, when the first step runs, then a computed list can offer them.
- Given a computed list returns an empty array, when the library selects a step, then the action is not available. This is not a configuration error.
- Given one action has two inputs and one computed list is empty, when the library selects a step, then the action is not available.
- Given a computed list returns an object, when `call` runs, then it receives that same object, not a copy.
- Given a computed list returns a value that is not an array (`Array.isArray` is `false`), for example a promise, a `Set` or `undefined`, when the library evaluates it under each runner, then it is a configuration error that names the action and says that a computed list must return an array synchronously ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).

A computed list must have no side effect, must be cheap and must return a stable order. A list built from a `Set` or a `Map` keeps insertion order, which is stable only if the actions add entries in the same order. An action must take such values as inputs and must not pick them with `Math.random`, because a seed cannot repeat that call. A computed list that throws fails the law with reason `error` ([ADR 0003](../adr/0003-verification.md)).

### LA-6 Keep declarations the same in every run

As a developer, I want an error when my declarations change between runs. Then a replay and a report mean what they say.

- Given the action names or their order differ from the first run, when the library validates, then it is a configuration error.
- Given the input names, their order, the generator kind, the integer bounds or the fixed list length differ from the first run, when the library validates, then it is a configuration error.
- Given an input changes between a fixed list and a computed list, when the library validates, then it is a configuration error.
- Given an action has `when` in one run and not in another, when the library validates, then it is a configuration error ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given a computed list has another length or other values in another run, when the law runs, then it is not an error.
- Given a fixed list has new objects with the same length in each run, when the law runs, then it is not an error.
- Given the [Changed declaration case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), when it runs under the command with each runner, then the exit code is 2 and no JSON file exists.

The library compares the declarations of every run with those of the first run, also in the runs of replay and shrinking. It does not compare the values of a fixed list. A value that changes between runs belongs in a computed list.

### LA-7 Give each law a stable name

As a developer, I want the law name to come from the class name. Then reports are readable, and I write the name once.

[ADR 0001](../adr/0001-public-api.md) holds the word rule. The library reads `constructor.name` of the object that the factory returns at registration. The project owner decided these details on 2026-12-10, and this document owns them. Only a final `Law` is removed. In TypeScript, `lawTest` marks a test, so a final `Test` in a class name is part of the name. An underscore stays as written, and the word rule never doubles it. A `$` or a letter outside ASCII in the class name is a configuration error.

- Given `BalanceNeverNegativeLaw`, when the library names the law, then the name is `balance_never_negative`.
- Given `HTTPRetryLaw`, then the name is `http_retry`.
- Given `OAuth2TokenLaw`, then the name is `o_auth2_token`.
- Given `LoginTest`, then the name is `login_test`.
- Given `Bylaw`, then the name is `bylaw`, because the rule removes only `Law` with an upper case `L`.
- Given `Balance_NeverLaw`, then the name is `balance_never`.
- Given a class named `Law`, or an anonymous class expression such as `new (class extends Law { ... })()`, when `lawTest` registers it, then it is a configuration error because the name is empty.
- Given a class expression assigned to a constant, such as `const WalletLaw = class extends Law { ... }`, then the name is `wallet`, because JavaScript gives the class the name of the constant.
- Given a class name with a character other than an ASCII letter, a digit or `_`, for example `$` or `Ü`, when `lawTest` registers it, then it is a configuration error.
- Given the same law file under node:test and under Vitest, when the law runs, then the name is the same under each runner.

A minifier that renames classes changes law names. Laws are test files, and neither runner minifies them. The guide must say that a law file must not go through a minifier.

### LA-8 Register a law with `lawTest`

As a developer, I want one call to register my law with the runner that I use. Then node:test and Vitest run it in the same way.

- Given a law file that imports `lawTest` from `@quodlex/lexlegis/node`, when node:test runs it, then the runner reports exactly one test for the law, and its name is the law name.
- Given a law file that imports `lawTest` from `@quodlex/lexlegis/vitest`, when Vitest runs it, then the runner reports exactly one test for the law, and its name is the law name.
- Given two `lawTest` calls with two different law classes in one file, when each runner runs it, then the runner reports two tests.
- Given a `lawTest` call inside a `describe` block of the runner, when each runner runs it, then the law runs, and the test name is the law name (APV).
- Given a Vitest project with `testTimeout` of 100 milliseconds, when a law takes longer, then it still passes under Vitest. Given the same law under node:test, then it also passes, because `lawTest` sets no time limit.
- Given a law that fails, when each runner runs it without the command, then the test of the law fails, and the runner output shows the text report of [`spec-reporting.md`](spec-reporting.md).
- Given a law file that imports `@quodlex/lexlegis/node` and runs under Vitest, or imports `@quodlex/lexlegis/vitest` and runs under node:test, when the runner loads it, then the law does not pass, and the message names the entry point to import (APV).
- Given `lawTest` with an argument that is not a function, when the file loads, then `lawTest` throws a configuration error.
- Given the core entry point `@quodlex/lexlegis`, when a module imports it, then neither `node:test` nor `vitest` is loaded.

Records, the `--law` filter and the stop file are in [`spec-reporting.md`](spec-reporting.md) and [`spec-reset.md`](spec-reset.md).

### LA-9 Find laws in `laws/`

As a developer, I want the runner to find my laws by their location. Then I do not register them in a list.

A law is a class in a law file under `laws/` at the project root, at any depth, with one `lawTest` call. The runner finds the files. The library keeps no registry ([ADR 0004](../adr/0004-command-runners-discovery.md)).

- Given law files in `laws/` and its subdirectories, one for each of the five name endings, when the command runs with each runner, then each law runs. The trial of unit 02.0 shows each of the five endings under both runners ([ADR 0004 amendment 2](../adr/0004-command-runners-discovery.md#amendment-2-2026-12-10)).
- Given a support module in `laws/` whose name does not end in `.test.<extension>`, when the command runs, then it does not run as a law, and a law file can import it.
- Given an abstract base class that extends `Law` and has no `lawTest` call, when the command runs, then it does not run as a law, and a law class can extend it. The law name comes from the concrete class.
- Given a test file outside `laws/`, when the command runs, then it does not run.
- Given a law file that has a plain runner test that is not a law, when the command runs, then the exit code is 2 ([ADR 0004](../adr/0004-command-runners-discovery.md)).
- Given a TypeScript law file with syntax that type stripping cannot remove, such as an `enum` or a constructor parameter property, when the command runs with node:test, then the file fails to load and the exit code is 2. The same file runs under Vitest.

A law file with no `lawTest` call, or one that the runner never reports, for example because a Vitest `exclude` pattern matches it, gives exit code 2 ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)). [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) owns this rule, with zero laws found and skipped tests.

Limits that the guide must state. Each one can give a false pass, because the library never sees the law:

- A law in a file whose name does not end in one of the five endings is invisible, for example `wallet.law.ts` or `wallet.spec.ts`.
- A law class without a `lawTest` call is invisible, if its file has another `lawTest` call. A file with no `lawTest` call at all gives exit code 2 ([RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)).
- Plain `node --test` and `vitest run` find only the files that their own patterns or configuration select. Only the command uses the `laws/` pattern.

### LA-10 Check optional methods and limits

As a developer, I want an error for an optional method of the wrong form. Then a limit, a rejection or a reset does not disappear without notice.

- Given `runs()` or `maxActions()` returns a value that is not a safe integer of 1 or more, when the test starts, then it is a configuration error and no run starts. This includes `0`, `-1`, `1.5`, `NaN`, `Infinity`, the string `'10'`, `10n` and a promise from an `async` method. The message names the law, the method and the expected form (APV for the upper bound of `Number.MAX_SAFE_INTEGER`).
- Given `runs()` or `maxActions()` throws, when the test starts, then it is a configuration error and no run starts ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given `rejections()` throws or returns a value that is not an array, or an entry that is not a constructor, for example `undefined`, a string or an error instance, when the test starts, then it is a configuration error and no run starts ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given `rejections()` returns the entry `Error` itself, when the test starts, then it is a configuration error, because it would accept almost every thrown value ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)).
- Given `rejections()` throws or returns a wrong value only in a run, when the library calls it in that run, then it is a configuration error. `afterRun` behavior is in [HK-2](spec-reset.md#hk-2-clean-up-after-a-run-that-does-not-pass).
- Given an optional member such as `runs`, `beforeRun` or `rejections` that is not a function, for example a class field `runs = 10`, when the test starts, then it is a configuration error that names the member.
- Given an optional method defined as an arrow function class field, such as `runs = () => 10`, when the test starts, then the library uses it.
- Given an optional method that an abstract base law class defines, when a law class extends it, then the library uses it.

The library cannot detect a misspelled name such as `maxAction`, because it is an ordinary method. TypeScript detects it only with the `override` keyword and the `noImplicitOverride` option. The guide must show `override` on every optional method and recommend `noImplicitOverride`. What each optional method does is in [EX-5](spec-execution.md#ex-5-change-the-limits), [EX-6](spec-execution.md#ex-6-declare-rejections) and [HK-1](spec-reset.md#hk-1-reset-stored-state-around-every-search-run).

### LA-11 Reject duplicate law names

The command detects a duplicate law name from the records. [RP-4](spec-reporting.md#rp-4-keep-law-names-unique) owns this rule, its criteria and its limit under a plain runner. This document owns only how a name comes from a class (LA-7). The number LA-11 stays free, so that other references keep their meaning.

### LA-12 Explain a wrong declaration

As a developer or a coding agent, I want to know what is wrong and where. Then I can fix it and read no library code.

- Given any configuration error in this document, when it is shown, then the message starts with `lexlegis: configuration error:` and names the law, the action, input or method, and the expected form. If the law has no valid name, the message names the class name or says that the class has no name.
- Given `c.verify` gets a first argument other than `true` or `false`, for example a promise or a number, when a check calls it under each runner, then it is a configuration error, and the message says that `c.verify` needs `true` or `false` ([ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10)). This catches a missing `await`.
- Given a configuration error, when the law ends under either runner without the command, then the test of the law fails.
- Given a configuration error, when the command runs with each runner, then the law is not shown as passed, the exit code is 2 and no JSON file exists.
- Given a configuration error at registration or at test start, when the law ends, then no run started.
- Given a configuration error during a run, when the library handles it, then it does not repeat and does not shrink. Hook behavior is in [HK-2](spec-reset.md#hk-2-clean-up-after-a-run-that-does-not-pass).

In the [Partial run case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md), `b_broken` gives the configuration error of LA-2 for no action. [RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run) owns the case.

An example of the form, not the final text: `lexlegis: configuration error: law balance_never_negative, action withdraw, input amount: Gen.int(200, -10) needs min <= max`.

## Non-functional requirements

- Performance: no target. The specification has an [open question](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#open-questions) on speed, and nothing is measured. The guide tells developers to keep the factory, conditions and computed lists cheap.
- Security: a law is developer code with the same trust as a test. The library takes no untrusted input here.
- Reliability: LA-1, LA-6, LA-10 and LA-12 guard against a false pass. A wrong declaration must give a configuration error, not a `TypeError` from inside the library.
- Privacy: this feature stores and sends no data. Report content is in [`spec-reporting.md`](spec-reporting.md).
- Boundaries: the core imports no test runner, database code or framework. Each runner entry point imports only its own runner. `src/` stays flat ([architecture rules](../rules/architecture.md)).
- Compatibility: Node.js 22.18 or later, tested on 22, 24 and 26. Vitest 5 or later, as an optional peer dependency. The package is an ES module with no top-level await, so that a CommonJS law file can load it with `require` (open item 5). Linux and macOS are supported, and Windows is not ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)).
- Equal runners: each behavior that depends on the runner has an integration test under node:test and under Vitest ([testing rules](../rules/testing.md)).
- Observability: configuration error messages (LA-12).
- Rollout: a new package with no users to migrate. The specification is a draft, so names can change before a stable release.

## UX

The interface is TypeScript or JavaScript code and runner output. There is no graphical interface, so responsive layout and visual accessibility do not apply. Messages are plain text and do not depend on color.

- First use: install the package, write one law file under `laws/`, run `npx --no -- lexlegis`.
- `tsc` checks the required methods, the types of `call` arguments and the form of a condition. It checks the names of optional methods only with `override`. JavaScript checks nothing, so LA-1, LA-10 and LA-12 matter more there.
- Empty and error states: zero laws ([RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)) and configuration errors (LA-12).
- Reuse: the standard runners and their file discovery. There is no new runner and no registry.

## Documentation deliverables

The guide `doc/guide/laws.md` must cover these topics:

- The law form, the factory, and that the factory must have no side effect.
- An example in TypeScript and one in plain JavaScript, and the import line for each runner.
- `override` on optional methods and the `noImplicitOverride` option.
- `call` as an arrow function. A method passed without its object, such as `this.wallet.deposit`, loses `this`. A method bound in `actions()`, such as `this.wallet.deposit.bind(this.wallet)`, keeps the object of that moment. If an action replaces `this.wallet`, later steps still call the old object while `check` reads the new one, which can give a false pass.
- Conditions and computed lists: synchronous, cheap, no side effect, stable order, no `Math.random`.
- The order of input keys, and keys that look like array indexes.
- The name rule, with the examples of LA-7, and that a law file must not be minified.
- The location in `laws/`, the five name endings, and each limit of LA-9.
- Under node:test, a TypeScript law file must use syntax that type stripping can remove, and relative imports must end in `.ts`.

The report guide `doc/guide/report.md`, which owns the documented limits ([RP-12](spec-reporting.md#rp-12-start-from-the-documentation)), must list the limits of LA-9 and of duplicate names under a plain runner ([RP-4](spec-reporting.md#rp-4-keep-law-names-unique)) and their effect on the exit code. Each new guide page joins `doc/documentation_index.md`.

## Stakeholders and acceptance

The project owner is owner, engineer and the only sign-off. Acceptance needs all of these:

- Every story has a passing integration test under each runner where the behavior depends on the runner. All stories are required.
- The Condition and Changed declaration cases pass under each runner.
- The guide `doc/guide/laws.md` exists.

## Testing hints

The plan maps each story to its test file. These hints help it:

- Integration tests run real law files from fixture projects, each with its own `laws/` directory, through node:test, through Vitest and through the command. They assert status, reason, steps and the message from the records, and the exit code and the absence of a JSON file from the command.
- One fixture law file can serve both runners if only its import line differs. A test can create the second file from the first.
- Tests that depend on chance set `LEXLEGIS_SEED`, or use a fixture in which only one choice is possible.
- The compile errors of LA-1 and LA-2 are type tests: `tsc --noEmit` on a fixture with `// @ts-expect-error` lines.
- Unit tests with `node:test` cover the name rule and the validation of declarations with tables.
- The tests of this document need the run loop of [`spec-execution.md`](spec-execution.md) and the records of [`spec-reporting.md`](spec-reporting.md). Assertions on hooks join when [`spec-reset.md`](spec-reset.md) is built, and assertions on repeat and shrinking join when [`spec-replay-shrinking.md`](spec-replay-shrinking.md) is built.

## Open items

Decided after this PRD was drafted. Each item is closed, and the text above follows the decision:

1. Decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10): a configuration error that a generator throws inside `actions` stays a configuration error.
2. Decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10): each factory case of LA-1 is a configuration error.
3. Decided by the project owner on 2026-12-10 (LA-7): only a final `Law` is removed, a final `Test` stays, `_` stays as written and is never doubled, and a `$` or a letter outside ASCII is a configuration error. No specification change.
4. Decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10): a law file with no record and no reported test gives exit code 2 ([RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)).
6. Decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10) for a condition and a computed list (LA-4, LA-5). `when` called twice, or with a value that is not a function, is decided there too (item 11 below).
9. Settled: this document owns the form of the optional methods and every configuration error. [`spec-execution.md`](spec-execution.md) and [`spec-reset.md`](spec-reset.md) own their meaning and refer to LA-10.

Still open:

5. Decided in [ADR 0004 amendment 2](../adr/0004-command-runners-discovery.md#amendment-2-2026-12-10) after the trial of unit 02.0: `.test.cts` is not a law file under either runner, because Vitest cannot load it. `.test.cjs` works under both runners.
7. New behavior, APV. `lawTest` detects that it runs under the other runner and names the right entry point (LA-8). The way to detect it, for example the `VITEST` environment variable, is not trialled. Recommended: as LA-8 says.
8. APV. A `lawTest` call inside a `describe` block keeps the law name as the test name, and the command links its record (LA-8). Not trialled under either runner. Recommended: as LA-8 says.
10. Documented limit ([Language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits)), shared with [`spec-reporting.md`](spec-reporting.md) and [`spec-law-protection.md`](spec-law-protection.md): a law file whose name no runner matches, and a law class with no `lawTest` call in a file that has another one (LA-9), are not detected. A duplicate name under a plain runner is not detected either ([RP-4](spec-reporting.md#rp-4-keep-law-names-unique)). The guide must state each and that the exit code can be 0. Version 0.1 guards them only by approval of changes to `laws/`.
11. Decided in the [ADR 0003 amendment](../adr/0003-verification.md#amendment-2026-12-10): a configuration error for `when` called twice, or with a value that is not a function (LA-4), or for an input that `Gen` did not create or a symbol key (LA-2), or for `when` in one run and not in another (LA-6).

APV, each with the recommended answer used above:

1. A limit must be a safe integer of 1 or more.
2. An input that `Gen` did not create, or a symbol key, is a configuration error.
3. `when` called twice or with a value that is not a function, and `when` in one run and not in another, are configuration errors (LA-4, LA-6).
4. The checks of LA-8 for the wrong entry point and `describe`.

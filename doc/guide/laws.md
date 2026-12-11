# Write laws

A law is a rule that must always hold, for example "a balance is never negative". You declare the starting state, the calls that the library can make, and the checks. The library chooses the calls and their input, and searches for a sequence that breaks the rule.

This guide covers how to declare a law. [`execution.md`](execution.md) covers how the library runs it.

## The law form

A law is one class that extends `Law`. It has three required methods:

- `given()` creates the starting state of one run.
- `actions()` returns the calls that the library can make. Each call is an `action`.
- `check(c)` checks the rule. It calls `c.verify(ok, message)`.

`lawTest` registers the law with your test runner. It takes a factory: a function that returns a new law object.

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

The same law in plain JavaScript, in a file such as `laws/wallet.test.mjs`:

```js
import { action, Gen, Law } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/vitest'; // or '@quodlex/lexlegis/node'
import { InvalidAmount, Wallet } from '../src/wallet.js';

class BalanceNeverNegativeLaw extends Law {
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
  check(c) {
    c.verify(this.wallet.balance >= 0, `balance is ${this.wallet.balance}`);
  }
  rejections() {
    return [InvalidAmount];
  }
}

lawTest(() => new BalanceNeverNegativeLaw());
```

Import `lawTest` from `@quodlex/lexlegis/node` when you run laws with node:test, and from `@quodlex/lexlegis/vitest` when you run them with Vitest. If a law file imports the wrong one, the file fails to load, and the message names the right entry point.

## The factory

`lawTest` calls the factory once when the runner loads the file, to read the law name. It calls the factory once more when the test starts, to read the limits. Then it calls the factory once for each run. So the factory must have no side effect and must be cheap.

The factory can pass a dependency to the law constructor. The law then needs no module variable:

```ts
lawTest(() => new BalanceNeverNegativeLaw(new Wallet(100)));
```

The factory must return a new object of the same class each time. A factory that returns a promise (an `async` factory), another value, an object of another class or the same object twice gives a configuration error.

## Optional methods

`rejections()`, `runs()`, `maxActions()`, `beforeRun()` and `afterRun()` are optional. Write `override` on each one, and turn on the TypeScript option `noImplicitOverride`. Then TypeScript tells you when a name is wrong, for example `maxAction`. Without `override`, the library cannot see a wrong name, because it is an ordinary method.

An optional member must be a method. A class field such as `runs = 10` gives a configuration error. An arrow function field such as `runs = () => 10` works. A method of a base law class works too.

`runs()` and `maxActions()` must return a safe integer of 1 or more. `rejections()` must return an array of error classes, and must not contain `Error` itself.

## Actions and `call`

`action(name, inputs, call)` declares one call. `inputs` is a plain object that maps each input name to a generator: `Gen.int(min, max)`, `Gen.bool()`, `Gen.string()` or `Gen.choice(values)`. Use `{}` for an action with no input. `call` gets one object with one value for each input name.

Write `call` as an arrow function, so that it uses `this` of the law. A method passed without its object, such as `this.wallet.deposit`, loses `this`. A method bound in `actions()`, such as `this.wallet.deposit.bind(this.wallet)`, keeps the object of that moment. If an action later replaces `this.wallet`, the bound method still calls the old object, while `check` reads the new one. That can give a false pass.

The library draws the inputs in the order of `Object.keys(inputs)`. JavaScript puts keys that look like array indexes, such as `'2'`, before the other keys.

## Conditions and computed lists

`action(...).when(cond)` makes the action available only while `cond` returns `true`. A computed list, `Gen.choice(() => this.ids)`, takes its values from the state of the run. An action with an empty computed list is not available.

```ts
action('cancel', { id: Gen.choice(() => this.orderIds) }, ({ id }) => this.shop.cancel(id))
  .when(() => this.open);
```

A condition and a computed list must:

- be synchronous. A condition must return `true` or `false`, and a computed list an array. `() => this.items.length` is wrong: write `() => this.items.length > 0`.
- be cheap, because the library calls them before each step.
- have no side effect.
- return the same order for the same state. Do not use `Math.random`, because a seed cannot repeat it.

The library calls a condition with no `this`, so use an arrow function. Call `when` once on each action.

## The same declarations in every run

The names and the order of the actions, the input names, the generator kinds, the integer bounds, the length of each fixed list and the presence of `when` must be the same in every run. A change gives a configuration error. A value that changes between runs belongs in a computed list.

## Law names

The law name comes from the class name. The library removes a final `Law` and writes the rest in lower snake case:

| Class | Law name |
| --- | --- |
| `BalanceNeverNegativeLaw` | `balance_never_negative` |
| `HTTPRetryLaw` | `http_retry` |
| `OAuth2TokenLaw` | `o_auth2_token` |
| `LoginTest` | `login_test` |
| `Bylaw` | `bylaw` |
| `Balance_NeverLaw` | `balance_never` |
| `const WalletLaw = class extends Law {}` | `wallet` |

A class named only `Law`, a class with no name, and a class name with a character other than an ASCII letter, a digit or `_` give a configuration error. A minifier renames classes, so a law file must not go through a minifier. Two laws with the same name in one project are an error under the `lexlegis` command, but not under a plain runner.

## Where laws live

Put law files in `laws/` at the project root, at any depth. A law file name ends in `.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs`. A `.test.cts` file is not a law file, because Vitest cannot load it. A support module in `laws/`, such as a base law class, must not end in one of these endings.

These laws are invisible to the library, so they can give a false pass:

- A law in a file with another name ending, for example `wallet.law.ts` or `wallet.spec.ts`.
- A law class with no `lawTest` call, in a file that has another `lawTest` call.
- A law file that a plain `node --test` or `vitest run` does not select. Only the `lexlegis` command uses the `laws/` pattern.

Under node:test, a TypeScript law file runs by type stripping. It must use only syntax that type stripping can remove: no `enum` and no constructor parameter property. Relative imports must end in `.ts`.

## Configuration errors

A wrong declaration gives a configuration error. Its message starts with `lexlegis: configuration error:` and names the law, the action, the input or the method, and what is expected. For example:

```text
lexlegis: configuration error: law balance_never_negative, actions: Gen.int(200, -10) needs two safe integers with min <= max
```

A configuration error never counts as a pass. Under a plain runner, the test of the law fails, or the file fails to load. Under the `lexlegis` command, the law did not run.

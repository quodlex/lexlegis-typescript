# lexlegis for TypeScript and JavaScript

lexlegis is an npm package, `@quodlex/lexlegis`, that searches for a sequence of calls that breaks a rule of your application. You write a law: a rule that must always hold, with the setup and the actions that test it. The library runs many random sequences of the actions and checks the rule after each step. If the rule breaks, it makes the sequence smaller and shows it with a seed that repeats it.

An example test checks only the sequences that you thought of. Many bugs need a sequence that you did not think of, for example a refund after a cancel, or a second withdrawal after a deposit. With lexlegis, you list the possible calls, and the library chooses the sequences. This method is known as stateful property-based testing.

**A pass is not proof.** It means only that the search found no failure.

lexlegis runs laws under node:test and under Vitest, and treats both runners as equals. It follows the [lexlegis specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md), which is a draft. The package has no release yet. It uses the [MIT licence](LICENSE).

## How it works

A law is a class with three methods:

| Method | What you write |
| --- | --- |
| `given()` | The start state |
| `actions()` | The calls that lexlegis can make, and the inputs of each call |
| `check(c)` | The rule that must stay true. `c.verify(condition, message)` states it |

For each law, lexlegis creates a new law object and calls `given()` and `check(c)`. Then it chooses an available action and its input values, makes the call and calls `check(c)` again, up to 20 steps. It repeats this up to 500 times. An error that you list in `rejections()` means that the application refused the call, and the search continues. Any other error fails the law. A law also fails if it tested nothing: an action that is never accepted, or a check that never verifies anything.

## Requirements

- Node.js 22.18 or later, on Linux or macOS
- Vitest 5 or later, only if you run laws under Vitest
- No runtime dependency

## Installation

In the root of your project, for node:test:

```sh
npm install --save-dev @quodlex/lexlegis
```

For Vitest:

```sh
npm install --save-dev @quodlex/lexlegis vitest
```

Until the first release, install a packed copy of the repository. [`doc/guide/install.md`](doc/guide/install.md) shows each step from an empty project to a first result.

## Example: a wallet

A wallet must never have a balance below zero. This one has a bug: `withdraw` accepts one more than the balance.

### Under node:test

Save the file as `laws/wallet.test.ts`:

```ts
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/node';

class InvalidAmount extends Error {}

class Wallet {
  balance = 100;
  deposit(amount: number) {
    if (amount <= 0) throw new InvalidAmount();
    this.balance += amount;
  }
  withdraw(amount: number) {
    if (amount <= 0) throw new InvalidAmount();
    if (amount > this.balance + 1) throw new InvalidAmount();
    this.balance -= amount;
  }
}

class BalanceNeverNegativeLaw extends Law {
  wallet = new Wallet();
  given() {
    this.wallet = new Wallet();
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

### Under Vitest

The law is the same. Only the import of `lawTest` differs. Save the file as `laws/wallet.test.ts`:

```ts
import { action, Gen, Law, type C } from '@quodlex/lexlegis';
import { lawTest } from '@quodlex/lexlegis/vitest';

class InvalidAmount extends Error {}

class Wallet {
  balance = 100;
  deposit(amount: number) {
    if (amount <= 0) throw new InvalidAmount();
    this.balance += amount;
  }
  withdraw(amount: number) {
    if (amount <= 0) throw new InvalidAmount();
    if (amount > this.balance + 1) throw new InvalidAmount();
    this.balance -= amount;
  }
}

class BalanceNeverNegativeLaw extends Law {
  wallet = new Wallet();
  given() {
    this.wallet = new Wallet();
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

Node.js runs the file by type stripping, so `package.json` needs `"type": "module"`, and the file can hold types but no TypeScript feature that needs code, such as `enum`. For plain JavaScript, save the law without its types as `laws/wallet.test.mjs`. [`doc/guide/laws.md`](doc/guide/laws.md) explains each part.

## Run the laws

```sh
npx --no -- lexlegis
```

`--no` stops `npx` from downloading a package, and `--` makes npm pass every option to the command. The command finds the law files under `laws/` and runs them under Vitest if `package.json` lists `vitest`, and under node:test if it does not. `--runner=node` or `--runner=vitest` chooses the runner. `--law=<name>` runs one law, `--json=<file>` also writes a JSON report and `--timeout=<seconds>` changes the time limit of 600 seconds.

| Exit code | Meaning |
| --- | --- |
| 0 | Each law passed |
| 1 | One or more laws failed |
| 2 | Laws did not run, in full or in part. Standard error names each cause |

## Read the report

The faulty wallet gives exit code 1 and a report like this one:

```text
FAILED balance_never_negative (check), seed 48213, 162 runs
  balance is -1
  1. withdraw(amount: 40)
  2. withdraw(amount: 61)
  replay: LEXLEGIS_SEED=48213 npx --no -- lexlegis --law=balance_never_negative

1 law: 0 passed, 1 failed. Exit 1.
```

The last step is a `withdraw` that leaves a balance of -1. The seed repeats the search: run the replay line to see the same failure while you fix the bug ([`doc/guide/replay.md`](doc/guide/replay.md)). Without the bug, the law passes and the exit code is 0. [`doc/guide/report.md`](doc/guide/report.md) explains the text report, the JSON file and the limits.

`node --test` and `vitest run` also run laws and show the same failure, but they cannot give exit code 2, do not detect two laws with one name and write no JSON report. **CI (continuous integration) must use the command.**

**A report can hold secrets or personal data.** It shows inputs and messages, also in CI logs. Use test data only. Actions and hooks have real effects, so use disposable databases and services.

A person must approve each change to a law. [`doc/guide/law-protection.md`](doc/guide/law-protection.md) shows how to set this up on your code host.

## Guides

| Guide | Content |
| --- | --- |
| [`install.md`](doc/guide/install.md) | From an empty project to a first result, under each runner |
| [`laws.md`](doc/guide/laws.md) | Write laws: the law form, actions, generators, conditions and names |
| [`execution.md`](doc/guide/execution.md) | How a law runs: the search, rejections, errors and verifications |
| [`replay.md`](doc/guide/replay.md) | Seeds, replay and shrinking |
| [`report.md`](doc/guide/report.md) | The command, reports, exit codes and limits |
| [`reset.md`](doc/guide/reset.md) | Reset state between runs with `beforeRun` and `afterRun` |
| [`database.md`](doc/guide/database.md) | Roll back a PostgreSQL database with `@quodlex/lexlegis/pg` |
| [`law-protection.md`](doc/guide/law-protection.md) | Protect laws from unapproved changes |

All documents are in the [documentation index](doc/documentation_index.md).

## Contributing

Read [CONTRIBUTING.md](CONTRIBUTING.md), the [code of conduct](CODE_OF_CONDUCT.md), the [security policy](SECURITY.md) and [SUPPORT.md](SUPPORT.md). [CHANGELOG.md](CHANGELOG.md) lists the changes.

## Licence

[MIT](LICENSE)

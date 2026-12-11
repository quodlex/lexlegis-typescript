# Install lexlegis and get a first result

These steps start from an empty npm project and end with a law that finds a bug, under node:test or under Vitest. You need Node.js 22.18 or later, on Linux or macOS.

The package has no release on the npm registry yet. Until the first release, step 2 works only with a packed copy: run `npm pack` in a copy of the repository after `npm ci`, and give the path of the `.tgz` file in place of `@quodlex/lexlegis`.

## 1. Make a project

```sh
npm init -y
npm pkg set type=module
```

In a project that you have, skip this step. `type=module` lets a `.test.ts` law file use `import`.

## 2. Add the package

Choose one runner. node:test is part of Node.js:

```sh
npm install --save-dev @quodlex/lexlegis
```

For Vitest, install Vitest 5 or later with the package:

```sh
npm install --save-dev @quodlex/lexlegis vitest
```

The command uses Vitest when `package.json` lists it, and node:test when it does not.

## 3. Write a law

Save this file as `laws/wallet.test.ts`. The wallet has a bug: `withdraw` lets the balance go to -1. In a real project, the law imports your application.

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

For Vitest, change the second line to:

```ts
import { lawTest } from '@quodlex/lexlegis/vitest';
```

Node.js runs the file by type stripping, so the file can hold types but no TypeScript feature that needs code, such as `enum`. For plain JavaScript, save the law without its types as `laws/wallet.test.mjs`. [`laws.md`](laws.md) explains each part.

## 4. Run the laws

Run the command at the project root:

```sh
npx --no -- lexlegis
```

The law fails, and the exit code is 1. The report shows the calls that break the rule. The last one is a `withdraw` that leaves a balance of -1. The report also shows a seed and a replay line, which repeat the failure ([`replay.md`](replay.md)). [`report.md`](report.md) explains the report.

## 5. Fix the bug

Replace this line:

```ts
    if (amount > this.balance + 1) throw new InvalidAmount();
```

with this line:

```ts
    if (amount > this.balance) throw new InvalidAmount();
```

## 6. Run the laws again

```sh
npx --no -- lexlegis
```

The law passes, and the exit code is 0. A pass is not proof. It means only that the search found no failure.

## Next

- In CI (continuous integration), run `npx --no -- lexlegis`, not plain `node --test` or `vitest run`. Only the command gives exit code 2 when laws did not run.
- A report can hold secrets or personal data. Use test data only.
- Actions and hooks have real effects. Reset stored state between runs ([`reset.md`](reset.md)), and use a disposable database ([`database.md`](database.md)).
- [`law-protection.md`](law-protection.md) shows how to stop unapproved changes to your laws.

# ADR: Public API, package and build

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#shape) lists the parts of a law and their names. A library changes only the letter case and syntax that its language requires. The [architecture rules](../rules/architecture.md) require a small public API and an ADR (architecture decision record) for each change to it.

JavaScript has two test runners in common use, node:test (built into Node.js) and Vitest. The project owner decided on 2026-12-10 that the package supports both as equals.

A trial on 2026-12-10 showed that Node.js 24 refuses to strip types from a `.ts` file under `node_modules` (`ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`). A package that ships only `.ts` files cannot be imported. On the same day, `typescript-eslint` 8.75.0 accepted TypeScript only below 6.1, and TypeScript 7.0.2 was the latest release.

## Decision

### Package

- The npm package is `@quodlex/lexlegis`. The repository is `github.com/quodlex/lexlegis-typescript`.
- The minimum Node.js version is 22.18, the first Node.js 22 release that strips types without a flag. CI tests Node.js 22, 24 and 26.
- The package is an ES module. It ships JavaScript and declaration files in `dist/`, which `tsc -p tsconfig.build.json` builds. The source uses `.ts` in relative imports, and `rewriteRelativeImportExtensions` rewrites them.
- The source uses only syntax that type stripping can remove (`erasableSyntaxOnly`), so the tests run the source with no build.
- The project uses TypeScript 6.0 until `typescript-eslint` supports a later version.
- The package has no runtime dependency. Vitest 5 or later is an optional peer dependency.

### Entry points

| Entry point | Exports | Imports a runner |
| --- | --- | --- |
| `@quodlex/lexlegis` | `Law`, `action`, `Action` (type), `C`, `Gen`, `InputGen` (type) | No |
| `@quodlex/lexlegis/node` | `lawTest` | `node:test` |
| `@quodlex/lexlegis/vitest` | `lawTest` | `vitest` |
| `@quodlex/lexlegis/pg` | `begin`, `Tx`, `PgClient` (type), `PgPool` (type), `PgLease` (type), `QueryConfig` (type), `QueryResult` (type). Added by the amendment below | No |
| `lexlegis` (bin) | The command, see [ADR 0004](0004-command-runners-discovery.md) | Each, when selected |

```ts
// @quodlex/lexlegis
type ErrorClass = abstract new (...args: any[]) => Error;

abstract class Law {
  abstract given(): void | Promise<void>;
  abstract actions(): Action[];
  abstract check(c: C): void | Promise<void>;
  rejections(): ErrorClass[];          // default: []
  runs(): number;                      // default: 500
  maxActions(): number;                // default: 20
  beforeRun(): void | Promise<void>;   // default: does nothing
  afterRun(): void | Promise<void>;    // default: does nothing
}

function action<I extends Record<string, InputGen<any>>>(
  name: string,
  inputs: I,
  call: (args: { [K in keyof I]: I[K] extends InputGen<infer T> ? T : never }) => unknown,
): Action;

class Action {
  when(cond: () => boolean): this;
}

class C {
  verify(ok: boolean, message: string): void;
}

const Gen: {
  int(min: number, max: number): InputGen<number>;
  bool(): InputGen<boolean>;
  string(): InputGen<string>;
  choice<T>(values: readonly T[] | (() => readonly T[])): InputGen<T>;
};

// @quodlex/lexlegis/node and @quodlex/lexlegis/vitest
function lawTest(factory: () => Law): void;
```

### Rules

- `lawTest` registers one test of its runner. Its name is the law name.
- `lawTest` calls `factory` once to read the name when it registers the test. When the test runs, it calls `factory` once more to read `runs` and `maxActions`, and then once for each run. The first two calls are not runs. `factory` must have no side effect.
- The name of a law is the name of its class without a final `Law`, in lower snake case. A word starts at an upper case letter that follows a lower case letter or a digit. It also starts at the last letter of an upper case group that a lower case letter follows. `BalanceNeverNegativeLaw` gives `balance_never_negative`. `HTTPRetryLaw` gives `http_retry`. An empty result is a configuration error.
- `call`, `given`, `check` and the hooks can return a promise. The library awaits it. A condition and a choice function are synchronous.
- `inputs` is `{}` for an action with no input. The order of the keys is the order of the inputs.
- A rejection is a thrown value that is an `instanceof` an entry of `rejections()`. The library does not follow `cause`.
- A generator with a wrong range or an empty fixed list throws a configuration error when the law creates it.
- A limit that is not a whole number of 1 or more is a configuration error.

`Action`, `C` and `InputGen` are TypeScript syntax for parts of the shape, not new parts. `lawTest` is the glue to a test runner. The shape has no part for it, as Go has `Run`.

### Example: the wallet law

`Wallet` and `InvalidAmount` belong to the application.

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

A value from an earlier action uses a function:

```ts
action('cancel', { id: Gen.choice(() => this.orderIds) }, ({ id }) => this.shop.cancel(id))
  .when(() => this.open);
```

## Consequences

- A minifier that renames classes changes law names. Laws are test files, which are not minified.
- A misspelled optional method, such as `maxAction`, is not detected in JavaScript. TypeScript detects it only with `override`. The documentation must show `override`.
- The factory lets the developer pass dependencies to a law without a module variable.
- Custom generators are not possible in version 0.1.
- A user of Node.js below 22.18 can import the package, but cannot run laws written in TypeScript without a loader.

## Amendment (2026-12-10)

[ADR 0006](0006-database-adapter-api.md) adds the entry point `@quodlex/lexlegis/pg` to the table above, and `./pg` to `exports` in `package.json`. It is the optional adapter for `pg` and PostgreSQL. It imports no runner, no module of the core and no package. The package still has no runtime dependency, and `pg` is neither a dependency nor a peer dependency. The original text above is unchanged except for that table row.

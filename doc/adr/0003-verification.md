# ADR: What a verification is

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#execution) fails a law as vacuous if its checks verify nothing in any run. The test runner of the language defines what a verification is. If it has no definition, the library must define one.

Trials on 2026-12-10 with Node.js 24 and Vitest 5.1.2 showed:

- node:test has no count of assertions that a law can read. `t.plan` counts only `t.assert` calls on the context of the test, which a law does not have. `node:assert` counts nothing.
- Vitest counts each `expect` and `expect.soft` call in `expect.getState().assertionCalls`. A helper function that the test calls changes the count. A `node:assert` call does not change it.
- A failed `node:assert` call throws an error with `name` `AssertionError` and `code` `ERR_ASSERTION`. A failed `expect` call throws an error with `name` `AssertionError`.
- A failed `expect.soft` call throws nothing. Vitest marks the test as failed.

## Decision

`check` receives a `C`. These are verifications:

| Event in `check` | Verification | Result |
| --- | --- | --- |
| `c.verify(true, message)` | Yes, passed | None |
| `c.verify(false, message)` | Yes, failed | Reason `check`. The check continues |
| A thrown error with `name` `AssertionError` | Yes, failed | Reason `check`. The message is the message of the error |
| Under Vitest: an `expect` call that passes | Yes, passed | None |
| Under node:test: a `node:assert` call that passes | No | None |
| Any other thrown value | No | Reason `error` |

- If several verifications fail in one check, the message is the first failure message.
- The core does not import Vitest. The Vitest entry point gives the core a function that returns `expect.getState().assertionCalls`. The core reads it before and after each check. The node:test entry point gives no such function.
- The vacuous message for a law with no verification says to use `c.verify`.

### Errors

| Event | Result |
| --- | --- |
| `given`, `actions`, a condition or a choice function throws | Reason `error` |
| An action throws a value that is not a rejection | Reason `error` |
| `check` throws a value that is not an `AssertionError` | Reason `error` |
| A rejection | The run continues, and the checks run |
| A hook throws | Hook failure. See the [reset PRD](../specs/spec-reset.md) |

A thrown value is a rejection only when an action throws it. The same value from `given` or `check` is reason `error`.

## Consequences

- A developer who uses `node:assert` under node:test gets a vacuous failure if no check calls `c.verify`, not a false pass. The guide must say so.
- The same law can pass under Vitest and fail as vacuous under node:test, if its checks use only `expect`. The specification allows this, because each test runner defines what a verification is.
- `expect.soft` in a law is not supported. The library cannot see its failure. Vitest fails the test, and the command exits with 2, because no failed law record explains the failed test. The guide must say so.
- An error named `AssertionError` from another library also counts as a failed verification. This is the intended result for assertion libraries such as `chai`.
- An error that application code throws outside the promise that the library awaits, for example in a timer, does not reach the library. The test runner reports it, and the command exits with 2. The specification allows this as a documented limit ([Language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits)).

## Amendment (2026-12-10)

The execution and law authoring PRDs found gaps in this decision. These rules now apply:

- A wrong use of the library is a configuration error, even when the library can see it only during a run. The command then exits with 2. This covers:
  - a condition that returns a value other than `true` or `false`, such as a promise or a number;
  - a choice function that returns a value that is not an array;
  - `c.verify` with a first argument other than `true` or `false`;
  - a factory that throws, returns a value that is not a `Law`, returns a promise, returns an object of another class than at registration, or returns the same object twice;
  - `runs`, `maxActions` or `rejections` that throws, or returns a wrong value. A `rejections` entry must be a constructor, and must not be `Error` itself;
  - a configuration error that a generator throws inside `actions`.
- An `AssertionError` is any thrown object whose `name` property is the string `AssertionError`. It does not need to be an `instanceof Error`, so an error from another realm counts.
- The library does not look inside the `errors` of an `AggregateError`, as it does not follow `cause` for a rejection.
- If a check throws a value that is not an `AssertionError`, the reason is `error`, also when an earlier `c.verify` in the same check failed.
- `expect.assertions` and `expect.hasAssertions` do not work in a law, because Vitest checks them only at the end of the whole test. The guide must say so.
- A failed `expect.soft` in a hook is not visible to the library either. It gives the same result as in a check.
- These are also configuration errors: `when` called twice or with a value that is not a function; an action that has `when` in one run and not in another; an input that `Gen` did not create; an input key that is a symbol.

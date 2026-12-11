# Architecture rules (mandatory)

To deviate from a rule, write a new ADR first.

## Specification

- The package must follow the specification in `lexlegis-spec`, including its [shape](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#shape).
- If the package cannot follow a requirement, change the specification first.

## Boundaries

- The core must not import a test runner, database code or an application framework.
- Each test runner (node:test and Vitest) has its own entry point. The core never imports an entry point.
- An adapter is optional and has its own entry point.
- A third-party library for sequence generation stays behind an interface that this project owns.

## Structure

- Keep `src/` flat. Do not add layer folders such as `domain/` or `infrastructure/`. Runner glue is in `src/runners/`, and the command is in `src/cli/`.
- Dependencies point to the core. The command, the runner entry points and adapters import the core, and the core never imports them.
- A public name is exported from an entry point in `package.json` `exports`. Any other module is internal, and a user must not import it.
- Declare a small interface in the module that uses it. Return concrete types.
- Pass dependencies, such as the random source, output writers and environment lookup, as arguments. Do not use mutable module variables.
- Keep logic free of input and output where possible, so that a unit test can run it alone.
- The command `main` only calls a function that takes arguments, writers and the environment and returns the exit code. [ADR 0007](../adr/0007-command-process-handlers.md) lists the process handlers that it may also set.
- Write TypeScript that Node.js can run by type stripping alone (`erasableSyntaxOnly`). Use `.ts` in relative imports. The build rewrites them to `.js`.
- In tests, use hand-written fakes. Do not use a mock framework or the mock helpers of a test runner.

## Public API

- Keep the public API small.
- Each change to the public API needs an ADR.

## Simplicity

- Do not add an abstraction before a second real use exists.
- Do not add a dependency for a few lines of code. The package has no runtime dependency. Vitest is an optional peer dependency.

## Environment

- Run Node.js and npm in Docker through `scripts/node.sh`.

---

**Verification tag:** `MZCVDH`

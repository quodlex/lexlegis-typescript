# ADR: Process handlers in the command entry point

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

The [architecture rules](../rules/architecture.md) say that the command `main` only calls a function that takes arguments, writers and the environment and returns the exit code. `src/cli/main.ts` also sets `process.exitCode` to 2 and adds `uncaughtException` and `unhandledRejection` handlers that write the cause and exit with 2. Without them, Node.js and Vitest's own handler end the process with 1 on an uncaught error, and a stray exit, such as Vitest's signal handler, gives 0 or 1. Exit code 1 means that a law failed ([ADR 0004](0004-command-runners-discovery.md)), so the command would report a law failure that did not happen.

These handlers are process-wide and must stay active after `runCommand` returns, while the streams flush. In `runCommand`, every call, also each unit test with fake writers, would add listeners to the test process.

## Decision

`src/cli/main.ts` may, besides the call to `runCommand`:

- set `process.exitCode` to 2 before the call;
- add `uncaughtException` and `unhandledRejection` handlers that write `lexlegis: the command failed` and the error to standard error and exit with 2;
- exit with the code of `runCommand` after both streams flush.

Nothing else goes in `main.ts`. A CLI commonly sets process-wide handlers in its entry point, its composition root, so the logic stays a function that a unit test can run alone.

## Consequences

- An uncaught error or a stray exit gives exit code 2, never 1.
- The handlers are not covered by unit tests. The command integration tests cover them.

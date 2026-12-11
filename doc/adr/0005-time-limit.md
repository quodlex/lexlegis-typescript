# ADR: A time limit for the command

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

A law, a hook or application code can return a promise that never settles. If a timer, a socket or a database connection keeps the process alive, the test process never ends. [ADR 0004](0004-command-runners-discovery.md) gives each law under Vitest a timeout of 0, and node:test has no default timeout. Without a limit, the `lexlegis` command waits forever, and a CI job ends only at the time limit of the CI host. The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits) requires exit code 2 when the test process ends before the library can report, for example after a timeout.

`go test` has a default limit of 10 minutes. The Go library passes `--timeout` to it.

## Decision

- The command has the option `--timeout=<seconds>`. The value is a whole number of 0 or more. The default is 600. `0` means no limit. Any other value gives exit code 2.
- The limit covers the whole execution of the runner, not one law.
- When the limit is reached, the command stops the runner and its child processes, and exits with code 2. The text report names each law whose record is `started`, and says that the time limit was reached.
- The command keeps a failure that a law recorded before the limit, with its seed, in the text report, as for a partial run.
- `lawTest` sets no time limit of its own. Under Vitest its timeout stays 0.

## Consequences

- A law that runs for more than 10 minutes needs `--timeout`. The guide must say so.
- Plain `node --test` and `vitest run` have no limit for a law. The specification allows this as a documented limit. The guide tells the developer to set a time limit on the CI job.
- A limit for one law, or for one hook, is not part of version 0.1.

## Amendment 1 (2026-12-10)

A `--timeout` above 2147483 seconds (about 24.8 days) is no limit, as `0` is. Node.js timers cannot wait longer, and a shorter real limit would make the report name a limit that was not used.

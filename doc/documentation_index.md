# Documentation index

| File | Read it when |
| --- | --- |
| [`../README.md`](../README.md) | You need an overview or the first example |
| [`../CONTRIBUTING.md`](../CONTRIBUTING.md) | You prepare a change or a pull request |
| [`../CHANGELOG.md`](../CHANGELOG.md) | You make a change that a user can see |
| [`../SECURITY.md`](../SECURITY.md) | You handle a security report |
| [`../CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) | You handle a conduct report |
| [`../SUPPORT.md`](../SUPPORT.md) | You answer a question about where to get help |
| [`guide/install.md`](guide/install.md) | You install the package in a project and want a first result under node:test or Vitest |
| [`guide/laws.md`](guide/laws.md) | You write a law: the law form, actions, conditions, names and where law files live |
| [`guide/execution.md`](guide/execution.md) | You need to know how a law runs: the search, rejections, errors, verifications and vacuous laws |
| [`guide/replay.md`](guide/replay.md) | You need to repeat a failure with its seed, or to know how the library shortens a failing sequence |
| [`guide/report.md`](guide/report.md) | You run the `lexlegis` command, read the text report or the JSON file, need the exit codes, or need the limits of the command and the plain runners |
| [`guide/reset.md`](guide/reset.md) | You reset stored state between runs with `beforeRun` and `afterRun`, or need to know what a reset does not undo and what happens when a hook fails |
| [`guide/database.md`](guide/database.md) | You roll back a PostgreSQL database after each run with `@quodlex/lexlegis/pg`, or need the limits of that adapter |
| [`guide/law-protection.md`](guide/law-protection.md) | You protect `laws/` and the law job from unapproved changes. Its example files are in [`guide/protection/`](guide/protection/) |
| [`release-notes-0.1.0.md`](release-notes-0.1.0.md) | The owner publishes the first version and needs the draft release notes |
| [`rules/architecture.md`](rules/architecture.md) | Before you write or change code |
| [`rules/testing.md`](rules/testing.md) | Before you write code, a PRD or a plan |
| [`adr/0001-public-api.md`](adr/0001-public-api.md) | You work on the public API, the package, the build, law names or declarations |
| [`adr/0002-own-generation-and-shrinking.md`](adr/0002-own-generation-and-shrinking.md) | You work on generators, runs, seeds or shrinking |
| [`adr/0003-verification.md`](adr/0003-verification.md) | You work on checks, failures, errors or vacuous laws |
| [`adr/0004-command-runners-discovery.md`](adr/0004-command-runners-discovery.md) | You work on the command, the runner entry points, discovery or exit codes |
| [`adr/0005-time-limit.md`](adr/0005-time-limit.md) | You work on the time limit of the command |
| [`adr/0006-database-adapter-api.md`](adr/0006-database-adapter-api.md) | You work on the `pg` adapter, its entry point, its errors, its control statement rules or its escape detection |
| [`adr/0007-command-process-handlers.md`](adr/0007-command-process-handlers.md) | You work on `src/cli/main.ts` or the exit code of an uncaught error |
| [`specs/spec-law-authoring.md`](specs/spec-law-authoring.md) | You work on law declarations, names, `lawTest` or discovery |
| [`specs/spec-execution.md`](specs/spec-execution.md) | You work on generators, the run loop, rejections, verification or vacuity |
| [`specs/spec-reset.md`](specs/spec-reset.md) | You work on hooks or hook failures |
| [`specs/spec-replay-shrinking.md`](specs/spec-replay-shrinking.md) | You work on seeds, replay or shrinking |
| [`specs/spec-reporting.md`](specs/spec-reporting.md) | You work on records, reports, the command, exit codes or CI |
| [`specs/spec-database-adapter.md`](specs/spec-database-adapter.md) | You work on the `pg` adapter |
| [`specs/spec-law-protection.md`](specs/spec-law-protection.md) | You work on the protection of `laws/` |
| [`plans/plan-01-foundation.md`](plans/plan-01-foundation.md) | You set up the repository, the package, CI or the test layout, or need the build order of all plans |
| [`plans/plan-02-write-discover-laws.md`](plans/plan-02-write-discover-laws.md) | You build law declarations, names, `lawTest` registration and discovery |
| [`plans/plan-03-run-laws.md`](plans/plan-03-run-laws.md) | You build generators, the run loop, verification and vacuity |
| [`plans/plan-04-reset.md`](plans/plan-04-reset.md) | You build the reset hooks and hook failures |
| [`plans/plan-05-replay-shrink.md`](plans/plan-05-replay-shrink.md) | You build seeds, replay and shrinking |
| [`plans/plan-06-command-reports.md`](plans/plan-06-command-reports.md) | You build records, the command and reports |
| [`plans/plan-07-database-adapter.md`](plans/plan-07-database-adapter.md) | You build the `pg` adapter |
| [`plans/plan-08-law-protection.md`](plans/plan-08-law-protection.md) | You build the protection guide, the example files and the trials |
| [`plans/plan-09-conformance-release.md`](plans/plan-09-conformance-release.md) | You check conformance or prepare the release |
| [`trials/trial-pg-adapter.md`](trials/trial-pg-adapter.md) | You work on the `pg` adapter or ADR 0006, and need what `pg` and PostgreSQL 18 did in the trial of unit 07.0 |

Guides for users go in `guide/`, PRDs go in `specs/`, plans go in `plans/` and trial records go in `trials/`. A short trial result goes in its plan, under the unit.

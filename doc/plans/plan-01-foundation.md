# Plan 01: Foundation (repository, package, CI, test layout)

**Status: Proposed.** Sequences the shared base for the seven PRDs in `../specs/`. It implements no PRD story.

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

This plan also holds the build order of the whole set. The other eight plans refer to it.

## Scope

**In scope:** the repository state, the package files, build, lint, type check, the Docker scripts, CI, the test layout and the fixture project helper that every integration test uses.

**Out of scope:** every PRD story. The command (plan 06), the `pg` entry point and the database compose file (plan 07), the README and the release (plan 09).

## What exists on 2026-12-10

A working skeleton, with no git repository:

- `src/`: `Law`, `action`, `C`, `Gen`, a run loop, splitmix64 on `BigInt`, seeds, draws, a shrinker, and `lawTest` in `src/runners/node.ts` and `src/runners/vitest.ts`.
- `test/`: unit tests (`unit-*.test.ts`), `behavior.test.ts`, `wallet.test.ts`, and two wallet files that call `lawTest` in process (`wallet.node-runner.test.ts`, `wallet.vitest.ts`). They pass under both runners.
- `package.json` (ES module, `exports` for `.`, `./node`, `./vitest`, Vitest as an optional peer), `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `vitest.config.ts`, `stryker.config.json`, `sonar-project.properties`.
- `scripts/node.sh`, `scripts/coverage.sh`, `scripts/mutate.sh` (CPU and memory caps), `.github/workflows/ci.yml` (Node.js 22, 24, 26) and `sonar.yml`.
- `npm run lint` reports 45 `@typescript-eslint/no-non-null-assertion` errors.

Each later plan says what of the skeleton it keeps, reworks or replaces. Nothing is rebuilt from scratch if it already meets the ADRs.

## Build order of the set

The plan numbers name the topics. They are not a strict build order. A unit name such as `06.1` means unit 1 of plan 06.

| Step | Units | Why here |
| --- | --- | --- |
| 1 | 01.1 | A clean lint and a git repository come before any change that a reviewer reads |
| 2 | 01.0, then 01.2, 01.3 | Every integration test needs the fixture arrangement. The trial proves it first |
| 3 | Early trials, in any order: 02.0, 03.0, 04.0, 06.0, 07.0, 08.0 | They use the skeleton `lawTest` or no library code. Their results can change a design. 08.0 needs owner inputs and a host repository |
| 4 | 02.1 | The run loop calls the declaration checks and the name rule |
| 5 | 03.1, 03.2 | Generators, then the run loop with a minimum seed read and a minimum record write |
| 6 | 02.2, 03.3 | The law cases need the run loop. Vacuity needs a complete search |
| 7 | 06.1 | Full records and the failure text. Reset and replay assert on them |
| 8 | 04.1, 04.2 | Hooks and hook failures in the search |
| 9 | 07.1, then 07.2, 07.3, 07.4 | ADR 0006 before any adapter code. The adapter needs hooks and records, not shrinking or the command |
| 10 | 05.0, 05.1, 05.2, 05.3, 05.4, then 04.3 | Replay and shrinking, then the hook rules inside them |
| 11 | 06.2, 06.3, 06.4, 06.5, 06.6 | The command needs records, hooks and shrinking |
| 12 | 02.3, 04.4, 04.5, 04.6, 07.5, 08.1, 08.2 | Each needs the command |
| 13 | 09.1, 09.2, 09.3, then 09.4 | Conformance in CI, documents, the public repository, release readiness |
| 14 | 08.3 | The full host trial installs a published package. It waits for the owner to publish |

### Where the order cannot be built as listed

1. Plan 02 cannot finish before plan 03. Its integration tests run real laws, so they need the run loop of 03.2. LA-9 also needs the command (02.3 after 06.2).
2. The record part of plan 06 (06.1) comes before plans 04 and 05. Their tests read records.
3. Plan 04 cannot finish before plans 05 and 06. HK-3 needs shrinking, and the stop file and exit code criteria need the command.
4. Plans 02, 03, 04 and 05 hold assertions that wait for plan 06. Each plan lists them under "Deferred assertions".
5. Plan 07 needs no shrinking and no command for 07.1 to 07.4. One DB-1 assertion waits for plan 05, and 07.5 waits for plan 06. So plan 07 can come before plan 05.
6. Unit 08.0 can run at any time once the owner supplies its inputs. Units 08.1 and 08.2 need plan 06. Unit 08.3 needs a published package, which plan 09 does not create.
7. Plan 09 needs plans 01 to 07 and units 08.1 and 08.2.

## Assumptions this plan makes (flagged, not decided)

1. CI is GitHub Actions in `.github/workflows/ci.yml`. The default branch is `main`.
2. All Node.js and npm commands go through `scripts/node.sh <version> ...`. Integration tests start child processes inside that one container.
3. Integration tests use `node:test` as the harness. They start node:test or Vitest on a fixture project in a child process. No test file runs `lawTest` in process after unit 09.1.
4. Fixture projects use the built package in `dist/`, so the test step runs after `npm run build`. Unit 01.0 shows that this works.

## Unit 01.0: Trial of the fixture arrangement

**Why first:** every integration test of plans 02 to 09 runs a fixture project. The arrangement is not tried (LP APV 13).

- Copy a fixture project to a temporary directory. Link `node_modules/@quodlex/lexlegis` to the repository root and `node_modules/vitest` to the installed Vitest. Run a `.test.ts` law file with `node --test` and with `vitest run`, on Node.js 22, 24 and 26.
- Show that the law file is type stripped (its real path is not under `node_modules`), that `@quodlex/lexlegis/vitest` and the runner load the same Vitest module, and that the root `vitest.config.ts` does not apply in the temporary directory.

**Tests:** throwaway trial code, not kept.

**Observability and rollback:** record each result in this plan. If the links fail, record the gap and use `npm pack` with an install from the tarball instead.

**Acceptance:** both runners run the fixture law on all three versions, or the chosen fallback is recorded.

### Result (2026-12-10)

Both runners ran the fixture law on Node.js 22.22, 24.22 and 26.15 with Vitest 5.1.2, in Docker. The links work, so no `npm pack` fallback is needed. The trial code was throwaway and is deleted.

- The arrangement: copy the fixture to a new directory under the temporary directory of the container, link `node_modules/@quodlex/lexlegis` to the repository root and `node_modules/vitest` to `node_modules/vitest` of the repository.
- Type stripping: the law file kept its temporary path (`/tmp/.../laws/wallet.test.ts`, from `import.meta.filename`) and has type-only syntax. Node.js loaded it under both runners. Node.js resolves the package link to its real path, so the package loads from `dist/`.
- One Vitest module: `vitest`, resolved from the project and from `dist/runners/vitest.js`, has the same real path, `node_modules/vitest/dist/index.js` of the repository. The Vitest law test registered and ran, which it cannot do with a second copy.
- The root `vitest.config.ts` does not apply: its `include` (`test/**/*.vitest.ts`) does not match `laws/wallet.test.ts`, and Vitest found and ran that file. The repository is not a parent of the temporary directory.
- Exit codes: 0 for the passing law, 1 for the law with the bug, under each runner and version.
- Found: on Node.js 22 and 24, `node --test laws/` treats the directory as a module and fails with `Cannot find module`. Node.js 26 accepts it. Pass files or a glob such as `"laws/**/*.test.ts"`. The helper of 01.3 passes files.
- Found: on Node.js 22, the default node:test reporter is TAP when the output is not a terminal. On 24 and 26 it is `spec`. Tests must not depend on the reporter format.

## Unit 01.1: Repository state and lint

**Why first:** CI and review need a repository and a clean lint.

- The owner runs `git init` and makes the first commit. Nothing is initialized yet. `dist/`, `coverage/` and `reports/` exist on disk and stay ignored.
- Fix the 45 `no-non-null-assertion` errors in `src/` and `test/` with narrowing or an explicit error. Do not turn the rule off.
- `tsconfig.json` and `eslint.config.js` ignore `test/fixtures/`, because fixtures break rules on purpose (Sonar already excludes them).
- Every new module in `src/` joins the `mutate` list of `stryker.config.json` in the unit that adds it.

**Tests:** the existing suite passes under both runners after the fix.

**Observability and rollback:** none at run time. Revert the commit.

**Acceptance:** `scripts/node.sh 24 npm run lint` and `npm run typecheck` report nothing. The tests pass on 22, 24 and 26.

### Result (2026-12-10)

- Not done: `git init` and the first commit. The owner does them (open item 1). `.gitignore` already lists `dist/`, `coverage/` and `reports/`.
- Fixed the 45 `no-non-null-assertion` errors. The rule stays on. Most assertions were on array index access, where TypeScript already gives the element type, so they did nothing and were removed. The others now narrow:
  - `src/draw.ts`: a choice draw without a list throws an internal error. A replayed choice with no list counts as out of range.
  - `src/run.ts`: a step reads the list of each input once and uses it only when it exists. `runOnce` rethrows the body error when the body gave no outcome.
  - `src/shrink.ts`: `same` is a type guard. `shrink` takes the failure to keep and returns the failure of its best outcome. `src/engine.ts` passes the narrowed failure.
  - Tests: `assert.ok` narrows `r.steps` and the chosen step, and the scripted random source fails when it runs out of values.
- `eslint.config.js` ignores `test/fixtures/`, and `tsconfig.json` excludes it.
- No new module in `src/`, so `stryker.config.json` is unchanged.
- Commands (Node.js 24 unless named): `npm run lint` and `npm run typecheck` report nothing. `npm test` passes 70 of 70 on 24, and `npm run test:vitest` passes 2 of 2. The definition-of-done run after 01.3 covers 22 and 26.

## Unit 01.2: Scripts and CI

**Why here:** every later unit is complete only when its tests pass on the three versions.

- `ci.yml` order: install, typecheck, lint, build, `npm test`, `npm run test:vitest` (until 09.1), audit. Build moves before the tests, because fixture tests use `dist/`.
- `scripts/coverage.sh` builds before it runs the tests.
- Keep `permissions: contents: read`, no secret, actions pinned by commit hash, and a user that is not root (RP-8 needs it).

**Tests:** a deliberately failing test on a branch makes the job fail. **This needs the repository on a host.** Check it once by hand, then remove it.

**Observability and rollback:** the CI log. Revert the workflow file.

**Acceptance:** the job is green on 22, 24 and 26 on the host.

### Result (2026-12-10)

- `ci.yml` now runs install, typecheck, lint, build, `npm test`, `npm run test:vitest` and audit, in that order. It keeps `permissions: contents: read`, no secret, the action pinned by commit hash, and `scripts/node.sh`, which runs as the user of the runner, not root.
- `scripts/coverage.sh` runs `npm run build` before the tests, and uses the same test globs as `npm test`. A run on Node.js 24 wrote `coverage/lcov.info` for `src/`. The fixture tests run `dist/` in child processes, which this coverage does not count (open item 3).
- Waits for the host: the check with a failing test on a branch, and a green job on 22, 24 and 26. There is no repository yet.

## Unit 01.3: Test layout and fixture helper

**Why here:** plans 02 to 09 share one helper. A second copy must not appear.

- Layout: unit tests stay flat as `test/unit-<topic>.test.ts`. Integration tests are `test/<topic>.node.test.ts` and `test/<topic>.vitest.test.ts`. Each runs the fixtures under the runner in its name. Shared cases live in `test/<topic>.cases.ts`. Command tests go in `test/cli/`, database tests in `test/db/`, fixture projects in `test/fixtures/<plan topic>/<case>/`, each with its own `package.json` and `laws/`.
- `test/helpers/project.ts`: `copyFixture(dir, runner)` makes the temporary project and rewrites the import line `@quodlex/lexlegis/node` to `/vitest` for Vitest, as LA testing hints allow. `runRunner(project, { files, env })` runs a plain runner. `runCommand(project, args, env)` is added in 06.2. Each returns the exit code, both streams and, from 03.2, the records.
- `npm test` runs `test/*.test.ts`, `test/cli/*.test.ts` and `test/conformance/*.test.ts`. Plan 07 adds `test:db` for `test/db/`.

**Tests:** one smoke test, `test/helper.node.test.ts` and `test/helper.vitest.test.ts`, runs the skeleton wallet fixture under each runner.

**Observability and rollback:** the helper prints both streams of a child when a test fails. Revert.

**Acceptance:** the smoke tests pass on the three versions.

### Result (2026-12-10)

- `test/helpers/project.ts`: `copyFixture(dir, runner)`, `runRunner(project, { files, env })` and `expectExit(result, code)`. `expectExit` puts both streams of the child in the assertion message, so a failed test shows them. `runRunner` returns the exit code and both streams. Records come in 03.2, and `runCommand` in 06.2.
- `runRunner` removes `NODE_TEST_CONTEXT`, `VITEST*` and `LEXLEGIS_*` from the inherited environment and sets `NO_COLOR=1`. Without the first, a `node --test` child of a node:test test reports to its parent and not to its own output. With no `files`, each runner uses its own discovery.
- The temporary project is not removed. Tests run in a container that Docker removes. The helper says this in a `shortcut:` comment.
- Fixture: `test/fixtures/foundation/wallet/` (the skeleton wallet law, with the bug when `WALLET_BUG=1`).
- Smoke tests: `test/helper.cases.ts`, `test/helper.node.test.ts` and `test/helper.vitest.test.ts`, two cases each (the law passes with exit 0, the law with the bug fails with exit 1 and shows `balance is -1`).
- `npm test` now runs `test/*.test.ts`, `test/cli/*.test.ts` and `test/conformance/*.test.ts`. A glob with no file is not an error on 22, 24 or 26.
- Commands: `npm test` passes 74 of 74 on Node.js 22, 24 and 26.
- Not changed: the Stryker command runs `test/*.test.ts`, which now includes the two smoke files. They run `dist/`, not the mutated `src/`, so they only add time. Mutation was not run in this batch.

## Story and test file table

This plan owns no PRD story and no conformance case.

## Security review

CI runs the code of pull requests, also from strangers once the repository is public. The job has read-only permission and no secret, and does not use `pull_request_target`. Actions are pinned by commit hash. `scripts/node.sh` mounts only the repository and refuses root. Temporary fixture projects live in the temporary directory of the container. The repository must hold no private name, token or path. Unit 09.3 checks this.

## Compatibility and rollout

No existing contract. If a Node.js image is not available, the job fails and nothing merges.

## Open items for the owner

1. Run `git init` and create `quodlex/lexlegis-typescript` on the host, private at first. Unit 01.2 needs it for CI. It becomes public in unit 09.3.
2. Publish `lexlegis-spec` at `https://github.com/quodlex/lexlegis-spec` before this repository becomes public, or the links in every document break.
3. Coverage from `node --test` may not include the child processes of fixture tests (not tried). Unit tests then carry the Sonar coverage. Accept this, or ask for a coverage trial.
4. `doc/documentation_index.md` says where guides, PRDs and plans go, but not trial records. Plans 07 and 08 create `doc/trials/`. Add that sentence when the first trial record is indexed.

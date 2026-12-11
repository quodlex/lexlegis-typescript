# Plan 09: Conformance check and release readiness

**Status: Built locally (2026-12-10).** What waits for the host and the owner is in each Result. Sequences RP-11 and RP-12 of the [reporting PRD](../specs/spec-reporting.md) and the [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). Needs plans 01 to 07 and units 08.1 and 08.2.

## Scope

**In scope:** the full wallet case under each runner through the command, proof that CI runs every conformance case, the removal of the in-process skeleton tests, `README.md`, `doc/guide/install.md`, `doc/guide/report.md`, the guide rows of the documentation index, `CHANGELOG.md`, a check for private names, the public repository, and a package that is ready to publish.

**Out of scope:** `npm publish`. The owner publishes, or not, after this plan. Also new features, release automation, other code hosts and the [outside version 0.1](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#outside-version-01) list.

## Assumptions this plan makes (flagged, not decided)

1. The first version is `0.1.0`. See open item 2.
2. CI cannot read the sibling repository `lexlegis-spec`, so the list of conformance cases is copied into a test of this repository.
3. Install tests use `npm pack` and install the tarball into an empty project in Docker. Vitest comes from the registry, so the test needs network access.

## Unit 09.1: Conformance and CI

**Why first:** nothing is released before the cases pass.

- Wallet fixtures in `test/fixtures/conformance/wallet/` (faulty) and `wallet-fixed/`, in TypeScript and in a plain JavaScript `.test.mjs` copy. Through the command under each runner: reason `check`, exit 1, the last step a `withdraw` that leaves -1, the same steps on replay with the reported seed, and exit 0 when fixed. This also completes the wallet criteria of RP-2.
- `test/conformance/cases.test.ts`: a map from each of the 15 case names of the specification to its owning test files (plans 02 to 06 and this plan). It checks that each file exists and holds a test whose name contains the case name, for each runner.
- Remove the skeleton tests that run `lawTest` in process: `test/wallet.node-runner.test.ts`, `test/wallet.vitest.ts`, `test/wallet.test.ts`, `test/behavior.test.ts`, the root `vitest.config.ts`, the `test:vitest` script and its CI step. The owner files cover them under both runners.
- `ci.yml` runs `npm test` on Node.js 22, 24 and 26 as a user that is not root.

**Tests:** as above. Break one case on a branch once and see the job fail. **This needs the repository on a host.**

**Observability and rollback:** the CI log.

**Acceptance:** all 15 cases pass in CI on the three versions, under both runners.

### Result (2026-12-10)

- Fixtures: `test/fixtures/conformance/wallet/` (the wallet of the specification with its bug) and `test/fixtures/conformance/wallet-fixed/`, each with `laws/wallet.test.ts` and a plain JavaScript copy `laws/wallet.test.mjs`. A test keeps one of the two files, because both hold the law `balance_never_negative`.
- `test/conformance/wallet.cases.ts`, called by `test/conformance/wallet.node.test.ts` and `test/conformance/wallet.vitest.test.ts` (2 tests each, one for each ending). Through the command with `--runner` and `--json`, and no `LEXLEGIS_SEED`: exit 1, status `failed`, reason `check`, message `balance is -1`, the last step a `withdraw`, and the replay line with the reported seed. A second run with that seed gives the same steps and the same text report. The fixed wallet exits with 0 and 500 runs.
- `test/conformance/cases.test.ts` (2 tests): the 15 case names of the specification, each with its owner file under each runner. For each file it reads the functions that the file calls from its `*.cases.ts` module with the runner name, and checks that one of their test titles holds the case name. Five titles did not hold the case name and now do: `RP-3: the No laws case`, `the Partial run case`, `RP-8: the Other file case`, `RP-9: the Selected law case` and `RS-2: ... the Invalid seed case`. The second test checks that `npm test` runs `test/*.test.ts`, `test/cli/*.test.ts` and `test/conformance/*.test.ts`, that CI runs `npm test` on Node.js 22, 24 and 26 through `scripts/node.sh` (which refuses root and runs as the user of the runner), and that CI no longer runs `test:vitest`.
- Removed: `test/wallet.node-runner.test.ts`, `test/wallet.vitest.ts`, `test/wallet.test.ts`, `test/behavior.test.ts`, the root `vitest.config.ts`, the scripts `test:vitest` and `pretest:vitest`, and the CI step "test (Vitest)". The Vitest integration tests run Vitest in child processes from `npm test`, so `npm run test:vitest` no longer exists. `CONTRIBUTING.md` says this.
- Commands: see the definition of done after unit 09.4.
- **Waits for the host:** a CI run on GitHub on the three versions, and the check that a broken case fails the job. The repository `quodlex/lexlegis-typescript` exists on GitHub, is public and is empty (read-only `gh` check). This directory is not a git repository.

## Unit 09.2: Documents

**Why second:** the documents describe the behavior that 09.1 proved.

- `README.md`: what lexlegis is, a pass is not proof, installation, the wallet example, `npx --no -- lexlegis` ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)), the secrets warning, CI must use the command, and links to the guides.
- `doc/guide/install.md` for each runner, and `doc/guide/report.md` with every point of RP-12, each row of the PRD language limits with its exit code, the RP-6 mapping, the raw relayed output, the seed above 2^53 and how to read it exactly, the limits of ADR 0003, ADR 0004 and ADR 0005, and Linux and macOS only.
- Add the report guide link to `doc/guide/law-protection.md`, and its check to `test/protection.test.ts`.
- The documentation index has one row for each page in `doc/guide/`. `CHANGELOG.md` lists the first version under "Unreleased", and says that a later change of draws or passes changes what a seed gives.

**Tests:** `test/docs.node.test.ts` and `test/docs.vitest.test.ts` follow `install.md` in an empty project with the packed package: the faulty wallet exits 1, the fixed one exits 0. `test/docs.test.ts` checks that every example in the README and the guides starts the command as `npx --no -- lexlegis`, and that each guide page has an index row.

**Observability and rollback:** none. Revert.

**Acceptance:** RP-12 tests pass.

### Result (2026-12-10)

- `README.md`: what lexlegis is, how it works, **a pass is not proof**, requirements, installation for each runner, the complete wallet law for node:test and for Vitest, the command with its options and exit codes, the report of the faulty wallet, CI must use the command, the secrets warning, law protection, and a table that links every guide. It follows the README of lexlegis-go and lexlegis-php.
- `doc/guide/install.md`: from an empty npm project to a first result under each runner (`npm init -y`, `npm pkg set type=module`, the install for node:test or Vitest, the law, `npx --no -- lexlegis` with exit 1, the fix, exit 0). It says how to use a packed copy until the first release.
- `doc/guide/report.md`: the command and its options, why `--no` and `--` ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)), runner choice, exit codes and the causes of code 2, the text report and the JSON file (both examples are the real output of the wallet with seed 48213), large integers with a `JSON.parse` reviver that keeps the exact digits, the RP-6 mapping, escaping and the raw relayed output, plain runners, the time limit, Vitest settings (`expect.soft`, `retry`, `bail`, setup files, concurrency), the nine language limits each with its exit code, the other limits of ADR 0003, ADR 0004 and ADR 0005, and Linux and macOS only.
- `doc/guide/law-protection.md` links the report guide in "The law job"; `test/protection.test.ts` checks it.
- The documentation index has a row for each of the eight pages in `doc/guide/`, and for the draft release notes. `CHANGELOG.md` names the first version under "Unreleased" and says that a later change of draws or passes changes what a seed gives.
- Tests: `test/docs.cases.ts`, called by `test/docs.node.test.ts` and `test/docs.vitest.test.ts` (2 tests each). The first runs the commands of `install.md` as written in an empty project under the temporary directory, with the packed package in place of the release and Vitest from the registry at the version of the repository: the faulty wallet exits with 1 and the last step is a `withdraw`, the fixed wallet exits with 0. The test fails if the guide shows any other command. The second checks that the text and JSON examples of `report.md` are what the command gives for the wallet, under each runner. `test/docs.test.ts` (7 tests): the README points of RP-12 and a link to each guide; the README wallet laws equal the law of the install guide for each runner, and its report equals the report guide example; every example in the README, `CONTRIBUTING.md`, the guides and the example workflows starts the command as `npx --no -- lexlegis` ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10) replaces the form that this unit first named); one index row for each guide page; every RP-12 point and each language limit row with its exit code in the report guide; the reviver of the report guide keeps 9223372036854775807; and the packed files (09.4).
- This follows the idea of PHP ADR 0009 and the Go `docs_test.go`: a text check of a shipped document is the integration test of a guide story, and the guide commands also run for real.

## Unit 09.3: Private names and the public repository

**Why here:** publication cannot be undone, so the checks come first.

- Preconditions: 09.1 and 09.2 are done, `LICENSE` is present, and each link to the specification works for a public reader.
- A person reads the tree and the full git history for private names, paths, accounts and secrets. This includes `package.json` fields, fixtures, trial records and test data. Do not commit a list of private names.
- The owner makes the repository public.

**Tests:** from an empty project in Docker, install the packed package of the public commit and run the wallet law.

**Observability and rollback:** none that is safe. A copy can exist after the repository is private again. Revoke any secret that leaked.

**Acceptance:** the person records the review, and the check above passes.

### Result (2026-12-10)

The review of the tree was done by the builder agent, not yet by a person. No list of private names was written to the repository.

- Scope: every file of the tree, including fixtures, plans, trial records, test data, `package.json`, both lock files and the `.github/` files. Ignored outputs (`node_modules/`, `dist/`, `coverage/`, `reports/`) were left out; `reports/mutation.json` holds a container path `/src/` only and is ignored by `.gitignore`.
- Searched for: the names of the owner's other projects, home and user paths, user names, email addresses, token and key forms (`ghp_`, `github_pat_`, `sk-`, `AKIA`, `xox`, private key headers, `password` and `token` assignments), IP addresses and every URL host.
- Found: nothing private. The only password is the throwaway `lexlegis-throwaway` of the compose database in `test/db/db.ts` and `test/db/compose.yaml` (an internal network with no published port). The `author` and the copyright holder are "Mystery Digital Limited", which the owner allows to be public. URL hosts are `github.com/quodlex/*` (the specification, lexlegis-go and this repository), `registry.npmjs.org` in the lock files, the sponsor links of dependencies in `package-lock.json`, and keepachangelog.com, semver.org and contributor-covenant.org.
- Each link to the specification resolves: every file and anchor exists in the local `lexlegis-spec`, and `gh` (read-only) shows `quodlex/lexlegis-spec` and `quodlex/lexlegis-go` as public.
- Not done: the git history review, because there is no history (this directory is not a git repository). A person must still read the tree, and the history once it exists.
- **Waits for the owner:** `quodlex/lexlegis-typescript` already exists on GitHub as a **public, empty** repository. The first push makes the whole tree public at once, so the person review must come before the first push. The install test from the public commit waits for that push; `test/docs.*.test.ts` already runs the same steps with the packed package of this tree.

## Unit 09.4: Release readiness

**Why last:** the package must be ready before the owner decides to publish.

- Preconditions: all plans complete except 08.3, and the review of 09.3 repeated for the commits since then.
- `package.json`: remove `"private": true`, set the version, keep `files: ["dist"]`, `exports` for `.`, `./node`, `./vitest` and `./pg`, the `bin`, `engines`, and Vitest as an optional peer.
- `npm pack --dry-run` lists only `dist/`, `README.md`, `LICENSE` and `package.json`. No `.ts` source ships (ADR 0001).
- Move the `CHANGELOG.md` entry to the version. Draft release notes that say that the specification is a draft.

**Tests:** from an empty project outside the repository, in Docker, on Node.js 22, 24 and 26, install the tarball and follow `install.md` under each runner. The faulty wallet exits 1, the fixed one exits 0. `@quodlex/lexlegis` loads with no Vitest installed.

**Observability and rollback:** nothing is published in this plan. A published version can be deprecated but not reused, so the owner publishes only after this unit.

**Acceptance:** the checks above pass, and the owner has the tarball and the notes.

### Result (2026-12-10)

Owner decisions for this batch: the version 0.1.0 is confirmed as the target, but the version stays `0.0.0` and `"private": true` stays until the owner publishes. Nothing was published, tagged or pushed.

- `package.json`: no change of fields. It keeps `files: ["dist"]`, the `exports` `.`, `./node`, `./vitest` and `./pg`, the `bin`, `engines` (`>=22.18`), Vitest as an optional peer, and the public `author`. The scripts `test:vitest` and `pretest:vitest` are removed (09.1).
- `npm pack --dry-run` lists 66 files: 62 under `dist/`, `CHANGELOG.md`, `LICENSE`, `README.md` and `package.json`. `files` names `CHANGELOG.md` (follow-up, 2026-12-10). No `.ts` source ships, only `.d.ts` files. `test/docs.test.ts` checks this.
- Draft release notes: [`doc/release-notes-0.1.0.md`](../release-notes-0.1.0.md). They say that the specification is a draft and that a later change of draws changes what a seed gives. The `CHANGELOG.md` entry stays under "Unreleased" until the owner sets the version.
- The install of the tarball in an empty project outside the repository, under each runner, is `test/docs.node.test.ts` and `test/docs.vitest.test.ts`, which run in `npm test` on Node.js 22, 24 and 26. The node:test case also shows that `@quodlex/lexlegis` and `@quodlex/lexlegis/node` load with no Vitest installed.
- Not done (owner): set the version, remove `"private": true`, move the `CHANGELOG.md` entry to the version, `npm publish`, the tag. Unit 08.3 waits for a published package.

#### Definition of done of the batch (ADR 0004 amendment 3, 09.1 to 09.4)

Run in Docker with `NODE_CPUS=4`, one command after another.

| Command | Node.js 22 | Node.js 24 | Node.js 26 |
| --- | --- | --- | --- |
| `npm ci` | | passes | |
| `npm run typecheck` | | passes | |
| `npm run lint` | | passes | |
| `npm test` | 319 tests: 314 pass, 5 skipped, 0 fail | 319 tests: 314 pass, 5 skipped, 0 fail | 319 tests: 314 pass, 5 skipped, 0 fail |
| `npm run build` | | passes | |
| `scripts/db-test.sh` (`npm run test:db`) | | 58 of 58 pass | |
| `npm audit --omit=dev --audit-level=low` | | 0 vulnerabilities | |
| `npm audit --audit-level=high` | | exit 0 (2 moderate, in development dependencies) | |
| `npm pack --dry-run` | | 65 files: `dist/`, `LICENSE`, `README.md`, `package.json` | |

`npm run test:vitest` no longer exists (09.1). The 5 skipped tests are the cases of the other runner in `test/cli/`. The compose stack was removed with `down -v`; no container or network of `lexlegis-db` remained.

## Story and test file table

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| RP-11 | `test/conformance/cases.test.ts`, `test/conformance/wallet.node.test.ts`, `test/conformance/wallet.vitest.test.ts`, and CI | 09.1 | 09.1 |
| RP-12 | `test/docs.node.test.ts`, `test/docs.vitest.test.ts`, `test/docs.test.ts` | 09.2 | 09.2 |

## Conformance cases owned

| Case | Story | Test file |
| --- | --- | --- |
| Wallet | RP-11 (criteria of RP-2) | `test/conformance/wallet.node.test.ts`, `test/conformance/wallet.vitest.test.ts` |

The other 14 cases belong to plans 02 (2), 03 (5), 04 (2), 05 (1) and 06 (4). RP-11 only checks that CI runs them.

## Security review

Publication is the main risk. A private name or a secret in the history stays public. A person reviews the tree and the history in 09.3, before the repository becomes public, and again in 09.4. CI keeps read-only permission and no secret. The packed package holds only `dist/` and the public files. The documents warn that reports can hold secrets and personal data, and that hooks and the adapter need a disposable database.

## Compatibility and rollout

First version, so nothing breaks. `0.x` allows later API changes, each with an ADR. Node.js 22.18 is the minimum. Vitest 5 or later is optional.

## Open items for the owner

1. Decide if and when to run `npm publish`, and secure the `@quodlex` scope on npm with two-factor authentication. Unit 08.3 waits for a published package.
2. Confirm the version `0.1.0`. **Decided (2026-12-10):** `0.1.0` is the target. The version is set only when the owner publishes.
3. The conformance cases are copied into this repository as fixtures. No document decides how to detect drift from the specification.
4. The seven PRDs are Draft. Decide if they need an independent review before the build starts.
5. Confirm that the `author` in `package.json` may be public. **Decided (2026-12-10):** yes, Mystery Digital Limited, as in the LICENSE of the Go and PHP repositories.

# Plan 08: Protect laws from unapproved changes

**Status: Proposed.** Sequences the [law protection PRD](../specs/spec-law-protection.md) (LP-1 to LP-5) with [ADR 0004](../adr/0004-command-runners-discovery.md).

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Build order: see [plan 01](plan-01-foundation.md#build-order-of-the-set). **Unit 08.0 can run at any time after the owner supplies its inputs. Units 08.1 and 08.2 need plan 06. Unit 08.3 needs a published package.**

## Scope

**In scope:** `doc/guide/law-protection.md`, `doc/guide/protection/CODEOWNERS`, `doc/guide/protection/laws-node.yml`, `doc/guide/protection/laws-vitest.yml`, the trial record with its drafts, and the tests that read these files and run their command line.

**Out of scope:** a git hook, a call to a host API, a check of host settings, file generation in a user project, and detection of a weaker law. No change to `src/`.

**Cut order:** LP-5 first.

## Inputs needed from the owner

1. A trial repository on GitHub, and this repository on a host (01.1).
2. A second person who is an approver.
3. An agent identity that is not an approver.
4. A token that can write commit statuses, short lived.

## Assumptions this plan makes (flagged, not decided)

1. Text checks of the shipped files, together with a real command run under each runner, count as the integration test of a guide story (PRD APV 12).
2. The PRD puts all tests in `test/protection.test.ts`. This plan keeps the text checks there and runs each example workflow in its own file, `test/protection.node.test.ts` and `test/protection.vitest.test.ts`, so that each runner has its own test file as the [testing rules](../rules/testing.md) ask.
3. The tests use the fixture arrangement of 01.3 (PRD APV 13). They read the command line from the workflow, replace `${{ runner.temp }}` with a temporary directory, and run only a line that starts with `npx --no -- lexlegis` ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)).
4. Unit 08.1 chooses the current major versions of `actions/checkout`, `actions/setup-node` and `actions/upload-artifact`, pinned by commit hash (PRD APV 11).
5. The Vitest configuration file names come from unit 06.0 (PRD open item 6).

## Unit 08.0: Host trial (can change the design, can run early)

**Why first:** GitHub behavior is not verified. The guide cannot claim anything before this trial. **It needs a repository on a host and the four owner inputs.**

- Draft `doc/trials/law-protection/CODEOWNERS` and `doc/trials/law-protection/laws.yml`, with a placeholder job that can be made to fail.
- A person runs each case that needs no real law: cases A and B, the `vitest.config.ts` case, and the six skip or missing cases. Set GitHub Actions as the expected source of the `laws` check for the status case.
- Record the "Unit 0" section of `doc/trials/trial-law-protection.md`, with roles only. No token, account name or private repository name. Index it.
- A person changes host settings, not a coding agent.

**Tests:** manual.

**Observability and rollback:** the trial record. Turn the host settings off to roll back. Revoke the token after the trial.

**Acceptance:** each case is recorded, and the observed answers to PRD open items 2 and 3 are in the record. This plan does not edit the PRD. If a case without approval is mergeable, stop: the guide is not released until a host setting blocks it.

### Result (2026-12-10)

Not started. The unit waits for the owner: a repository on a host and the four inputs listed above. No draft and no trial record exist yet.

## Unit 08.1: Law jobs

**Why here:** needs the drafts, the command and `--json` (06.4).

- Ship `laws-node.yml` and `laws-vitest.yml` from the draft, with each property of LP-3. They differ only in the `--runner` value and comments.

**Tests:** the "law job" rows: exit 0 (passing law), 1 (faulty wallet, with the JSON file) and 2 (no laws, no JSON file) under each workflow. Required and forbidden text, and the comparison of the two files.

**Observability and rollback:** the job log. Revert the examples.

**Acceptance:** the LP-3 exit code and workflow text tests pass.

### Result (2026-12-10)

**Stop point for the owner: the command line of LP-3 does not work through npx.** The PRD, ADR 0004 and its amendment write the command as `npx --no lexlegis <options>`. A trial in Docker on Node.js 22 (npm 10.9.8), 24 (npm 11.19.1) and 26 (npm 11.21.3), with a stub `lexlegis` bin that prints its arguments, gave:

| Command line | Arguments that reach `lexlegis` |
| --- | --- |
| `npx --no lexlegis --runner=node --json=/tmp/x.json` | `["/tmp/x.json"]`. npm takes `--runner` as an unknown option of its own (npm 11 warns "Unknown cli config") and `--json` as its own flag, and passes only the value |
| `npx --no -- lexlegis --runner=node --json=/tmp/x.json` | `["--runner=node", "--json=/tmp/x.json"]` |
| `npx --no lexlegis --law=a --runner=node` | none: npm stops with "No workspaces found: --workspace=a" |

So the LP-3 line exits with 2 (`Unexpected argument`) for every project, and the replay line that `src/report.ts` prints, `LEXLEGIS_SEED=<seed> npx --no lexlegis --law=<name>`, fails in npm before the command starts. This contradicts ADR 0004 (amendment), RP-2, RP-5, LP-3 and the guides that show options after `npx --no lexlegis`.

**Decided:** the owner's engineer decided the `--` form in [ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10). The replay line, the PRDs, the guides, the README and the tests now use `npx --no -- lexlegis`. The trial node:test case below was replaced by a test that the `--` form passes every option.

**Proposed amendment (as first written):** write the command as `npx --no -- lexlegis <options>` wherever options follow, in ADR 0004, the PRDs, the replay line of `src/report.ts` and `src/cli/text.ts`, and the guides. `npx --no` stays, so npx still downloads nothing. Only the owner can accept it.

What this batch did, so that the work is not lost and the tests stay true:

- `doc/guide/protection/laws-node.yml` and `laws-vitest.yml` use `npx --no -- lexlegis --runner=<runner> --json=${{ runner.temp }}/lexlegis.json`. Everything else follows LP-3: `pull_request` for `main`, one job `laws` with no matrix, `contents: read`, no secret, `persist-credentials: false`, Node.js `"24"` in the file, `npm ci`, and the upload with `if: ${{ !cancelled() }}`, `if-no-files-found: ignore` and 7 days. The actions are pinned by commit hash (PRD APV 11, looked up with read-only `gh api` calls): `actions/checkout` v7.0.1 (the hash of `ci.yml`), `actions/setup-node` v7.2.0 `8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce`, `actions/upload-artifact` v7.0.2 `cf430e030ddbb5b0abf93d22962f4752f3646cd9`. The two files differ only in `--runner` and comments.
- If the owner keeps `npx --no lexlegis`, the line of both workflows, the guide sentence about `--`, and the tests that check them must change, and the LP-3 exit code tests cannot pass.
- The draft of unit 08.0 does not exist (it waits for the host), so the workflows come from the PRD, not from a trial draft.
- Fixtures: `test/fixtures/protection/project/` (the protection fixture of LP-1: `package.json` with `@quodlex/lexlegis` and `vitest` as development dependencies, a provided `package-lock.json`, `laws/wallet.test.ts` with `laws/support/wallet-fake.ts`, `vitest.config.ts`; the tests add `.github/CODEOWNERS` and `.github/workflows/laws.yml` from the example files) and `test/fixtures/protection/limits/` (LP-5: a passing law and a failing wallet law in their own files, the fake `fakes/store.ts` outside `laws/`, `src/wallet.ts` with the bug and `src/wallet-fixed.ts`, and `vitest.config.ts`).
- Tests (plan assumption 2): `test/protection.cases.ts` reads the command line from the workflow, replaces `${{ runner.temp }}`, checks that it has no shell syntax and runs it with `npx` in the fixture project, with `LEXLEGIS_SEED=1` in the test process. `test/protection.node.test.ts` (5) and `test/protection.vitest.test.ts` (4): "law job" exit 0 (the fixture), 1 with the JSON file naming `balance_never_negative` as `failed` with reason `check` (the faulty wallet), and 2 with no JSON file (no law file), under each workflow; and a node:test case that shows the trial result above (`npx --no lexlegis --runner=node --json=<f>` exits with 2 and writes no file). `test/protection.test.ts` (7): the workflow text rows (each property, no path filter, no job or step condition except the upload, no `continue-on-error`, `|| true`, `--law`, `LEXLEGIS_SEED`, `LEXLEGIS_REPORT_DIR`, `LEXLEGIS_LAW` or `NODE_OPTIONS`, hashes with a version comment, Node.js 22.18 or later, and the comparison of the two files).
- Waits for the host: a run of the job on GitHub.

## Unit 08.2: Guide and code owners file

**Why here:** the guide describes the results of 08.0 and the jobs of 08.1.

- `doc/guide/law-protection.md`: host needs in general terms, the protected files with reasons, setup for each runner, the host settings, the law job, and the "Limits" section. Mark each host statement "(not verified)" unless 08.0 showed it. Until case B shows a blocked merge, do not claim that the specification is met.
- `doc/guide/protection/CODEOWNERS` with one line for each fixed LP-1 path and the comments.
- The matching rules of LP-1 are test code. An unknown pattern form fails the test.
- Link the report guide of 09.2 when it exists. Index the guide. `README.md` links it in 09.2.

**Tests:** the "protected files", "code owners example" and "limits" rows, and the guide rows of "law job".

**Observability and rollback:** the guide. Revert.

**Acceptance:** LP-1, LP-2 and LP-5 tests and the LP-3 guide criteria pass.

### Result (2026-12-10)

- `doc/guide/law-protection.md`: the six host needs without GitHub terms (a host that cannot enforce them does not meet the specification; a local git hook such as `husky` does not), the files to protect with the reason for each and the advice for other files, other package managers and other layouts, setup for each runner, the host settings, the law job and its rules, and the "Limits" section of LP-5. Each GitHub statement that is not verified says "(not verified)". The status line says that the setup is not shown to meet the specification, and that the command line waits for the owner (unit 08.1). It is in the documentation index. Not in it yet: the LP-4 trial cases (unit 08.3) and the link to the report guide of 09.2, which does not exist yet.
- `doc/guide/protection/CODEOWNERS`: one line for each fixed LP-1 path, each with `@your-org/law-approvers`, and comments that say to add the lines at the end, to replace the owner, and to add other files that the job reads.
- The matching rules of LP-1 are test code (`matches` and `owners` in `test/protection.cases.ts`). An unknown pattern form throws.
- Tests: `test/protection.test.ts` adds the rows "protected files" (the guide lists each path with its reason; each file of the protection fixture and each absent path text has the example owner), "code owners example" (one line per fixed path, the owner, the comments, `/.github/` covers the file itself, the example wins over an earlier `*` line; the guide covers the six needs, the settings and the git hook), the guide rows of "law job", and "limits". The runner files add, under each workflow: the protection fixture exits with 0 and each existing protected file has the example owner (LP-1, LP-2); a deleted and a renamed failing law file each turn exit 1 into 0 (LP-5). Under node:test only: a changed fake outside `laws/` turns exit 1 into 0. Under Vitest only: an alias in `vitest.config.ts` that replaces the wallet turns exit 1 into 0.
- Not done here: the link from `README.md`, which unit 09.2 adds.

#### Definition of done of the step 12 batch (06.2 follow-up, 02.3, 04.4, 04.5, 04.6, 07.5, 08.1, 08.2)

Run in Docker with `NODE_CPUS=4`, one command after another. `package.json` did not change, so `npm ci` was not run.

| Command | Node.js 22 | Node.js 24 | Node.js 26 |
| --- | --- | --- | --- |
| `npm run typecheck` | | passes | |
| `npm run lint` | | passes | |
| `npm test` | 317 tests: 312 pass, 5 skipped, 0 fail | 317 tests: 312 pass, 5 skipped, 0 fail | 317 tests: 312 pass, 5 skipped, 0 fail |
| `npm run test:vitest` | 2 of 2 pass | 2 of 2 pass | 2 of 2 pass |
| `npm run build` | | passes | |
| `scripts/db-test.sh` (`npm run test:db`) | | 58 of 58 pass | |
| `npm audit --omit=dev --audit-level=low` | | 0 vulnerabilities | |
| `npm audit --audit-level=high` | | exit 0 (2 moderate, in development dependencies) | |

The 5 skipped tests are the cases of the other runner in `test/cli/`. The compose stack was removed with `down -v`; no container or network of `lexlegis-db` remained.

## Unit 08.3: Trial section and full trial

**Why last:** a person follows only the finished guide, and the trial job installs the package with `npm ci`.

- Add the LP-4 cases and the "different result" text to the guide.
- A person runs every case from the guide text and records the "Full trial" section.

**Tests:** the "trial guide" rows, then manual.

**Observability and rollback:** the trial record.

**Acceptance:** the LP-4 tests pass, and each case gives the expected result or an exception that the PRD allows.

## Story and test file table

| Story | Integration test file | Built in | Complete after |
| --- | --- | --- | --- |
| LP-1 | `test/protection.test.ts` ("protected files"), `test/protection.node.test.ts`, `test/protection.vitest.test.ts` | 08.2 | 08.2 |
| LP-2 | `test/protection.test.ts` ("code owners example"), `test/protection.node.test.ts`, `test/protection.vitest.test.ts` | 08.0, 08.2 | 08.3 |
| LP-3 | `test/protection.test.ts` ("law job"), `test/protection.node.test.ts`, `test/protection.vitest.test.ts` | 08.1, 08.2 | 08.2 |
| LP-4 | `test/protection.test.ts` ("trial guide"), `test/protection.node.test.ts`, `test/protection.vitest.test.ts`, and the manual trial | 08.0, 08.3 | 08.3 |
| LP-5 | `test/protection.test.ts` ("limits"), `test/protection.node.test.ts` (fake), `test/protection.vitest.test.ts` (alias) | 08.2 | 08.2 |

## Conformance cases owned

None.

## Security review

The threat is an author, human or agent, who weakens a law or its job. The example jobs have `contents: read`, no secret and `persist-credentials: false`. They use `pull_request`, so code from a fork gets no secret. `npx --no` stops npx from downloading an unrelated package. Actions are pinned by commit hash, and the guide says to check a new hash. The status token can write statuses only, is short lived and never goes into a file. The agent identity has no administrator rights. The uploaded report can hold secrets, and the guide says to use test data only.

## Compatibility and rollout

No change to the package code. Users roll out in this order: merge the workflow and the code owners lines, run the job once, turn the host settings on.

## Open items for the owner

1. Supply the four inputs above.
2. Confirm PRD APV 12: text checks with a real command run count as integration tests for guide stories. If not, an ADR comes first.
3. Accept the split of `test/protection.test.ts` into a text file and one file for each runner.
4. Unit 08.3 needs a published package. Plan 09 does not publish. Either publish before 08.3, or allow the trial repository to install a packed tarball that it commits. Decide which.
5. If case B is mergeable, `lexlegis-spec` must say who counts as an author (PRD open item 2). That change is outside this plan.

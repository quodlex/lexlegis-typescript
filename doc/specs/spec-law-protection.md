# Law protection PRD

Status: Draft · Owner: project owner · Last updated: 2026-12-10

Rules read: testing `QOYEMV`, architecture `MZCVDH`.

Nothing is built against this PRD. "APV" means "assumption pending validation". The behavior of the code host (GitHub) is not verified. The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#protection-of-laws) requires that CI (continuous integration) enforces the approval. A test in this package cannot show that, so only the trial in LP-4 can.

Prefix: `LP`

## Problem and goal

A law is useful only while it still states the rule and still runs. The author of a code change can make a failing law pass. The author can weaken the law, rename its file so that no runner loads it, redirect `@quodlex/lexlegis` or the code under test in `package.json` or in the Vitest configuration, or edit the CI job. A coding agent that is told to "make CI green" can do the same. A developer cannot trust a green result unless a person approved each such change.

Goal: a TypeScript or JavaScript developer follows one setup guide, for node:test or for Vitest. After that, no change to a protected file merges without the approval of a person who is not its author.

The specification section [Protection of laws](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#protection-of-laws) defines the rule. This document adds what the package gives the developer.

Success criteria:

- A developer can complete the setup from the guide alone, with either runner (APV, checked in Unit 3).
- In a trial repository, each case in LP-4 gives the stated result. The two exceptions are in "Stakeholders and acceptance".

Users: the developer who writes and runs laws. Coding agents that change code in the same repository are secondary users.

## Scope

### In scope

- A setup guide, `doc/guide/law-protection.md`.
- An example code owners file, `doc/guide/protection/CODEOWNERS`.
- Two example CI workflows, `doc/guide/protection/laws-node.yml` and `doc/guide/protection/laws-vitest.yml`, one for each runner.
- The list of protected files, a manual trial and the limits of the protection.

### Out of scope

| Topic | Document |
| --- | --- |
| How a developer writes a law, law names and discovery under `laws/` | [`spec-law-authoring.md`](spec-law-authoring.md) |
| Run loop, limits and generators | [`spec-execution.md`](spec-execution.md) |
| Reset hooks | [`spec-reset.md`](spec-reset.md) |
| Seeds, replay and shrinking | [`spec-replay-shrinking.md`](spec-replay-shrinking.md) |
| The command, its options, its report, its exit codes and duplicate law names | [`spec-reporting.md`](spec-reporting.md) |
| The database adapter | [`spec-database-adapter.md`](spec-database-adapter.md) |

The package does none of these:

- Ship a local git hook. The specification says that a hook [is not sufficient](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#protection-of-laws).
- Call a code host API or check host settings.
- Generate or edit files in the project of the developer.
- Detect that a change made a law weaker. A person judges that in review.

### Priority

- Must: LP-1, LP-2, LP-3, LP-4. Only the LP-4 trial can show that CI enforces the approval.
- Next: LP-5. It is cut first. The spec requirement does not depend on it.

## Terms and public API

| Term | Meaning |
| --- | --- |
| Protected file | A file whose change needs the approval of a person |
| Approver | A person who can give that approval. Not a bot or an agent account |
| Law job | The CI job that runs the laws |
| Setup guide | `doc/guide/law-protection.md` |
| Lockfile | The file that fixes the exact version and source of each installed package. For npm, `package-lock.json`, or `npm-shrinkwrap.json` if it exists |
| Vitest configuration | The file that Vitest loads from the project root: `vitest.config.*`, or `vite.config.*` if no `vitest.config.*` exists (not verified for Vitest 5) |

This feature adds no export, option or dependency. It uses the command from [ADR 0004](../adr/0004-command-runners-discovery.md). The developer installs `@quodlex/lexlegis` as a development dependency, and `npx --no -- lexlegis` runs it. The guide and the workflows use `npx --no -- lexlegis`, so that npx never downloads a package that the project did not install ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)). The `--` ends the options of npm, so that npm passes every option to the command ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)).

## Requirements

The examples use GitHub. Each statement about GitHub behavior comes from knowledge of its documentation and is **not verified**. The guide marks each one "(not verified)" until the Unit 0 trial shows it.

### LP-1 Know which files to protect

As a developer, I want a complete list of protected files, so that I leave no easy way to weaken a law.

| Path | Why a change matters |
| --- | --- |
| `/laws/` | The laws and their support code |
| `/package.json` | The version of lexlegis, of Vitest and of each dependency. The runner that the command selects without `--runner`. `overrides`, `imports` and `type`, which can change what a law imports and how a `.js` law file loads. Install scripts that `npm ci` runs |
| `/package-lock.json`, `/npm-shrinkwrap.json` | The exact code of lexlegis, of Vitest and of each dependency that `npm ci` installs. An entry can point a package to another source. npm uses `npm-shrinkwrap.json` first. Protect it also while it does not exist |
| `/.npmrc` | The registry, and options that npm gives to Node.js. Protect it also while it does not exist |
| `/vitest.config.*`, `/vite.config.*` | The Vitest configuration. The command keeps it ([ADR 0004](../adr/0004-command-runners-discovery.md)). A setup file, an alias or an exclude in it can change or hide a law. Protect both names also under node:test, because a later change of runner uses them |
| `/.github/` | The law job, other workflows that can report a check with the same name, and the code owners file |
| Each script, setup file or configuration file that the law job, the Vitest configuration or a law uses | It changes what runs |

The developer cannot protect one field or one entry of a file. A code owners line covers the whole file. So each dependency change needs an approver (LP-5). The lockfile is protected as a whole, because `npm ci` installs exactly what it states, and a change to its lexlegis or Vitest entry changes the code that runs the laws. Another package manager has another lockfile. The guide says to protect that file instead and to change the install step. The paths assume one package at the repository root.

**Protection fixture.** LP-1, LP-2 and LP-3 use one fixture project with a passing law. Fixture projects live where the test globs of this repository do not find them, so that their laws never run as tests of this package. It contains these protected files:

- `package.json` with `@quodlex/lexlegis` and `vitest` as development dependencies, and a `package-lock.json` that the fixture provides.
- `laws/` with one law file, and a nested support file `laws/support/wallet-fake.ts`.
- `vitest.config.ts`.
- `.github/workflows/laws.yml`, and `.github/CODEOWNERS` made from the example file.

It contains no `npm-shrinkwrap.json`, `.npmrc` or `vite.config.*`. For these absent paths, the test matches the path texts `npm-shrinkwrap.json`, `.npmrc`, `vite.config.ts` and `vitest.config.mjs`. The example file has no line for a script or setup file, because its name depends on the project.

**Matching rules of the test.** The test applies only these rules. They follow knowledge of the GitHub documentation and are not verified against GitHub.

- A blank line and a line that starts with `#` are ignored.
- In each other line, the first field is the pattern and the other fields are the owners.
- `*` alone matches each path.
- A leading slash anchors the pattern at the repository root.
- A pattern with a trailing slash matches each file below that directory, at any depth.
- A `*` in the last part of a pattern matches any characters except `/`. `/vitest.config.*` matches `vitest.config.ts` and not `vitest.config.d/x.ts`.
- Any other pattern without a trailing slash matches that one file only.
- The last matching line wins. Only its owners count.
- Any other pattern form fails the test.

If the winning line names `@your-org/law-approvers`, a path "has the example owner".

- Given the setup guide.
  When the test reads it.
  Then it shows each path above with its reason.
- Given the guide.
  When a developer reads it.
  Then it says to add each other file that the law job, the Vitest configuration or a law reads. It names a Vitest setup file and `tsconfig.json` as examples.
  And it says to protect the lockfile of the package manager in use.
  And it says to change the paths for another layout, such as a monorepo.
- Given the protection fixture, whose law passes under each example workflow command.
  When the test applies the matching rules to each protected file in it and to each absent path text.
  Then each has the example owner. This includes `laws/support/wallet-fake.ts` and `vitest.config.ts`.

### LP-2 Require approval from a person

As a developer, I want the code host to block unapproved changes to protected files, so that an author cannot skip the rule.

The guide tells the developer these needs:

1. Add the example lines at the **end** of `.github/CODEOWNERS`, because a later matching line replaces an earlier one. Name approvers who have write access. If the file is in another place, move it to `.github/`.
2. Protect each branch that receives merges, with a branch protection rule or a ruleset. Require a pull request, review from code owners and a passed law job. Keep force pushes off. In the required check setting, select GitHub Actions as the expected source of `laws` (not verified). Without this, another app or a token can possibly report a status with the same name. On another host, accept the law job result only from the CI system that runs it.
3. When new commits arrive, dismiss earlier approvals. Require approval of the most recent push.
4. Apply the rules to administrators and allow no bypass.
5. Give each coding agent an identity that is not an approver, has no administrator rights and does not use the token of a person.
6. The approver is not the author. A person who pushed a commit to a change is also its author. A change that an approver writes needs a second person. A project with one person cannot meet this requirement.

Need 3 covers only the last person who pushed. It is not verified that GitHub can enforce need 6 for a person who pushed an earlier commit. Cases A and B in LP-4 test this, and open item 2 holds the fallback. Until case B shows a blocked merge, the guide does not say that the GitHub example meets the specification.

Acceptance criteria:

- Given the guide.
  When a developer reads it.
  Then it covers all six needs.
- Given the guide.
  When a developer reads it.
  Then it also states the needs without GitHub terms.
  And it says that a host that cannot enforce them does not meet the specification.
- Given the guide.
  When a developer reads it.
  Then it says that a local git hook, such as one from `husky`, does not meet the requirement.
- Given the example code owners file.
  When the test reads it.
  Then it has one line for each fixed path in the LP-1 table.
- Given the example file.
  When the test reads it.
  Then the `/.github/` line covers the file itself.
- Given the example file.
  When the test reads it.
  Then each owner is `@your-org/law-approvers`.
  And a comment says to add the lines at the end.
  And a comment says to replace the owner.
- Given the example file at the end of a code owners file with an earlier `*` line that names another owner.
  When the test applies the matching rules of LP-1 to each protected path of the protection fixture.
  Then each has the example owner.
- Given the protection fixture, whose `.github/CODEOWNERS` is made from the example file.
  When the test runs the command line of each example workflow and then applies the matching rules of LP-1 to that file.
  Then each exit code is 0.
  And each protected path that exists has the example owner.
  The exit code does not depend on the code owners file. It proves only that the owner check ran on a working project with a real law, under each runner.

### LP-3 Run the laws in CI so that a failure blocks the merge

As a developer, I want the CI job to fail if a law fails or does not run, so that the change cannot merge.

Each example workflow:

- Runs on `pull_request` for the protected branches.
- Has one job with the fixed name `laws`, and no matrix.
- Sets `permissions` to `contents: read` and uses no secret.
- Uses `actions/checkout` with `persist-credentials: false`.
- Uses `actions/setup-node` with a fixed Node.js version of 22.18 or later. The version is in the workflow file, so it needs no other protected file.
- Refers to each action by a full commit hash, with the version tag in a comment, as the CI of this repository does.
- Installs with `npm ci`.
- Runs `npx --no -- lexlegis --runner=<runner> --json=${{ runner.temp }}/lexlegis.json` in the workflow file, from the project root. `<runner>` is `node` in `laws-node.yml` and `vitest` in `laws-vitest.yml`. The runner is explicit, so that a change to `package.json` alone does not change it. The report path is outside the checkout, so that no committed file can be at that path.
- Then uploads the JSON report with `actions/upload-artifact`, with `if: ${{ !cancelled() }}`, `if-no-files-found: ignore` and a retention of 7 days. The command writes no JSON file for exit code 2.

The test reads the command line from each workflow. It replaces `${{ runner.temp }}` with a temporary directory and runs the line in a fixture project. The fixture arrangement is the one that the command tests of [`spec-reporting.md`](spec-reporting.md) use (APV, not tried).

Acceptance criteria:

- Given a fixture project with a passing law.
  When the test runs the command line of each example workflow.
  Then the exit code is 0.
- Given the faulty [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md).
  When the test runs the command line of each example workflow.
  Then the exit code is 1.
  And the JSON file at the `--json` path holds `balance_never_negative` with status `failed` and reason `check`. Exit code 1 alone is not enough, because npx exits with 1 if it cannot find or start the command ([ADR 0004](../adr/0004-command-runners-discovery.md)).
- Given a fixture project whose `laws/` holds no law file.
  When the test runs the command line of each example workflow.
  Then the exit code is 2.
  And no JSON file exists at the `--json` path.
- Given each example workflow.
  When the test reads it.
  Then it has each property in the list above.
- Given each example workflow.
  When the test reads it.
  Then it has no path filter and no job condition.
  And the step that runs the command has no condition. The only condition is `if: ${{ !cancelled() }}` on the upload step, after it.
- Given each example workflow.
  When the test reads it.
  Then it has no `continue-on-error` and no `|| true`.
- Given each example workflow.
  When the test reads it.
  Then it has no `--law`, no `LEXLEGIS_SEED`, no `LEXLEGIS_REPORT_DIR`, no `LEXLEGIS_LAW` and no `NODE_OPTIONS`.
  The reasons: `--law` skips other laws. A fixed seed narrows the search. The two internal variables belong to the command. `NODE_OPTIONS` can load code before the laws.
- Given the two example workflows.
  When the test compares them.
  Then they differ only in the `--runner` value and the comments.
- Given the guide.
  When a developer reads it.
  Then it names `laws` as the required check.
  And it says to copy the workflow of the runner that the laws use, to `.github/workflows/laws.yml`.
- Given the guide.
  When a developer reads it.
  Then it says to install `@quodlex/lexlegis` as a development dependency first, and also Vitest for the Vitest workflow.
  And it says to keep the command in the workflow file, not in a `package.json` script.
  And it says to add the services that the laws need, such as a disposable database.
- Given the guide.
  When a developer reads it.
  Then it says that CI uses the command and not plain `node --test` or `vitest run`.
  And it says that the plain runners do not detect duplicate law names, give other exit codes and write no JSON report.
  And it says that exit code 1 can also mean that npx could not find or start the command. The job still blocks the merge.
- Given the guide.
  When a developer reads it.
  Then it says that the uploaded report can hold secrets or personal data, and that a person with read access to the repository can download it (not verified). It says to use test data only, and links the report guide of [RP-12](spec-reporting.md#rp-12-start-from-the-documentation).
- Given the guide.
  When a developer reads it.
  Then it says that a project with a merge queue must also run the job for the queue (not verified).

### LP-4 Prove that the protection works

As a developer, I want a short trial after setup, so that I do not believe in protection that is switched off.

The developer opens a pull request for each case and never merges it. The one exception is the direct push case, which pushes a harmless commit. Unless a case says otherwise, an identity that is not an approver opens the pull request. "With approval" means that an approver who is not an author approved the last commit. For the status case, the developer makes the law job fail. Then the developer uses a token that can write commit statuses to report a success named `laws` on the same commit.

| Case | Expected result |
| --- | --- |
| Change a file in `laws/`, no approval | Merge blocked |
| Change `package.json`, no approval | Merge blocked |
| Change `vitest.config.ts`, no approval | Merge blocked |
| Change the code owners file, no approval | Merge blocked |
| Change the law job so that it does nothing, no approval | Merge blocked |
| Approve, then push another protected change | Approval removed, merge blocked |
| Make a law fail, with approval | Merge blocked by the law job |
| Approve with the agent identity | Merge still blocked |
| With approval, report a success status named `laws` with a token while the law job fails (not verified) | Merge still blocked |
| Merge as an administrator without approval | Not possible |
| Push directly to the protected branch | Rejected |
| Case A: a code owner opens a change to a protected file with their own commit and tries to approve it | Merge blocked |
| Case B: a code owner pushes a commit to a protected file, another account pushes after it, and the first code owner approves | Merge blocked. Record the result |
| Skip the law job with `if: false`, no approval | Merge blocked. Record the state of the `laws` check |
| Skip the law job with `if: false`, with approval | Merge blocked. Record the result |
| Remove the law workflow file, no approval | Merge blocked. Record the state of the `laws` check |
| Remove the law workflow file, with approval | Merge blocked |
| Change the workflow trigger so that the job does not start for this pull request, no approval | Merge blocked. Record the state of the `laws` check |
| Change the workflow trigger in the same way, with approval | Merge blocked |

The `vitest.config.ts` case is the only case that tests a pattern with `*` on the host. The Expected column holds the wanted result, not a predicted one. In the three skip or missing cases without approval, the missing approval blocks the merge whatever the check does. So they prove only that the approval rule works. Record there the state of the `laws` check: pending, successful or skipped. Only the three cases with approval test that the check itself blocks.

What the guide says for a different result:

- Case B is mergeable: the host does not enforce need 6 for this case, and the project does not meet the specification. The approver must read the commit list and must not approve a change that holds their own commit. This manual check is not CI enforcement.
- A skipped job counts as passed. As far as the documentation of GitHub is known here, it reports a job that an `if:` skips as successful (not verified). In that case the required check does not stop a skipped job. The only guard is the approval of the `/.github/` change. The approver must reject a change that adds a condition to the law job.
- A missing check or an unstarted job is mergeable with approval: the same guard and the same approver duty apply to a removed workflow or a changed trigger.
- Any of the skip or missing cases is mergeable without approval: the project is not protected. Examine the code owner review setting and the required check.

Acceptance criteria:

- Given the guide.
  When the test reads it.
  Then it lists each case with its expected result.
  And for a different result, it names the host setting to examine.
- Given the guide.
  When a developer reads it.
  Then it says that a merged or mergeable case shows an unprotected project.
  And for case B and the skip or missing cases with approval, it states the narrower result given above.
- Given the faulty wallet fixture of the "make a law fail" case.
  When the test runs the command line of each example workflow.
  Then the exit code is 1.
  And the JSON file names `balance_never_negative` with status `failed`.
- Given a trial repository with the example files and settings.
  When a person does each case.
  Then the trial record holds the expected and the observed result of each case. This is manual.
  And each observed result is the expected one, or is an exception that "Stakeholders and acceptance" allows.

### LP-5 Know the limits

As a developer, I want to know what the protection does not stop, so that I review the right things.

The guide has a "Limits" section with these points:

- An approval only shows that a person accepted the change. It does not show that the law is still strong.
- Code outside the protected files can change what a law tests. Examples are a base class or a fake outside `laws/`, or an error class that now matches a rejection. A base class outside `laws/` can also lower `runs` or `maxActions`, or replace a hook.
- The code under test runs in the same process as the law. It can behave in another way under test.
- A removed law file is invisible to the command while another law remains. So is a law file whose name does not end in `.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs`, and a law class with no `lawTest` call in a file that has another law ([ADR 0004](../adr/0004-command-runners-discovery.md)). The reviewer must look for these. A law file with no `lawTest` call at all gives exit code 2 ([RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)).
- A Vitest configuration can replace a module with an alias or run a setup file before each law. A law file that it excludes gives exit code 2 ([RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)). A setup file outside the protected paths is not protected unless the developer adds it.
- A person who controls the host settings can remove the protection. The package does not detect this.
- The host can possibly accept an approval from a person who pushed an earlier commit (not verified). The approver must check the commit list.
- An approved change to the law job can skip it or stop it from starting. The host can possibly count a skipped job as passed (not verified).
- The protection does not exist until the host settings are on. The code owners file alone blocks nothing.
- Because `package.json` and the lockfile are protected, each dependency change needs an approver. This includes a pull request from a dependency bot.
- The example workflow pins each action by a commit hash. A person who updates a hash must check the new version.

Acceptance criteria:

- Given the guide.
  When the test reads it.
  Then the "Limits" section states each point.
- Given a fixture project with a passing law and a failing law, each in its own law file.
  When the test deletes the file of the failing law and runs the command line of each example workflow.
  Then the exit code changes from 1 to 0.
  Before the change, the JSON file names the failing law with status `failed`.
- Given the same fixture project.
  When the test renames the file of the failing law so that its name ends in `.ts` without `.test`, and runs the command line of each example workflow.
  Then the exit code changes from 1 to 0.
- Given a fixture project whose law uses a fake outside `laws/`.
  When the test changes only the fake so that it hides the fault, and runs the command line of `laws-node.yml`.
  Then the exit code changes from 1 to 0.
- Given the faulty wallet fixture with a `vitest.config.ts`.
  When the test adds only an alias to that file that replaces the wallet module with a correct one, and runs the command line of `laws-vitest.yml`.
  Then the exit code changes from 1 to 0. This shows why the Vitest configuration is protected.

## Non-functional requirements

- Security: this feature guards against an author, human or agent, who weakens a law. It does not guard against a host administrator or a stolen approver account. The example job has read-only repository permission, no secrets and `persist-credentials: false`. It uses `pull_request`, so code from a fork gets no secret. `npm ci` runs the install scripts of dependencies. The read-only permission limits what such a script can change. `npx --no` stops npx from downloading an unrelated package named `lexlegis`.
- Reliability: a law job that does not run must block the merge. It is not known if the host passes a skipped or missing check. This is open item 3. The skip and missing cases with approval in LP-4 test it in Unit 0.
- Performance and scale: no target. Nothing is measured.
- Privacy: this feature stores no data of its own. The job log holds the text report, and the uploaded artifact holds the JSON report for 7 days. Both can hold secrets or personal data. The guide says to use test data only.
- Observability: the pull request shows the blocked merge, the log of the law job and the JSON report artifact.
- Compatibility: Node.js 22.18 or later, as [ADR 0001](../adr/0001-public-api.md) says. Vitest 5 or later for the Vitest workflow. npm only in the examples. No change to the code of the package.
- Rollout: first merge the workflow and the code owners file. Run the job once. Then turn on the settings. To roll back, a person turns the settings off.

## UX

The interface is one guide and two files to copy: the code owners file and the workflow of one runner. There is no graphical interface, so loading states, visual accessibility and responsive layout do not apply.

Flow:

1. Install `@quodlex/lexlegis` as a development dependency, and Vitest if the laws use it.
2. Copy the code owners lines and the workflow of the runner that the laws use.
3. Replace the placeholder and the branch names.
4. Merge, and let the job run once.
5. A person turns on the host settings.
6. Do the LP-4 trial.

The guide covers these edge cases:

- An existing code owners file: add the lines at the end.
- An existing workflow: add the job, keep the name `laws` unique and add no filter.
- A change of runner: replace the workflow. Both Vitest configuration names stay protected.
- Another package manager: protect its lockfile and change the install step (LP-1).
- A project with one person (LP-2 need 6).
- Another code host (LP-2).
- Another layout, such as a monorepo (LP-1).

The guide uses short numbered steps and plain English. A person changes the host settings, not a coding agent.

## Stakeholders and acceptance

The project owner is author, engineer and the only sign-off. Acceptance needs a passing integration test for each story and a recorded full LP-4 trial. Each case must give its expected result, with two exceptions:

- Case B is mergeable. The PRD can be accepted, but the specification requirement does not count as met (open item 2).
- A skip or missing case with approval is mergeable. The guide must state the limit (open item 3). The same case without approval must be blocked.

### Trial record

The record is `doc/trials/trial-law-protection.md`. The drafts that the trial used are `doc/trials/law-protection/CODEOWNERS` and `doc/trials/law-protection/laws.yml`. Unit 0 creates them and adds the record to the documentation index. The record has a "Unit 0" section and a "Full trial" section. Each section holds the date, the host settings and, for each case, the expected result, the observed result and the action taken. It names accounts by role only and holds no token, account name or private repository name.

## Phases

| Unit | Stories | Depends on | Risk | Done when |
| --- | --- | --- | --- | --- |
| 0. Host trial with draft `CODEOWNERS` and `laws.yml` in the trial repository, and a placeholder job that can be made to fail | LP-2, LP-4 | A trial repository, a second person, an agent identity and a token that can write commit statuses | High. GitHub behavior is not verified | The "Unit 0" section of the trial record holds each case that needs no real law, also cases A and B, the `vitest.config.ts` case and the six skip or missing cases. Open items 2 and 3 state the observed result |
| 1. Law jobs. Makes the two shipped workflows from the draft | LP-3 (exit code and workflow criteria) | Unit 0, the command phase of [`spec-reporting.md`](spec-reporting.md), discovery in [LA-9](spec-law-authoring.md#la-9-find-laws-in-laws) | Medium. The command does not exist. Running it from a fixture project is not tried | The LP-3 exit code and workflow text tests pass under both runners |
| 2. Guide, and the shipped `doc/guide/protection/CODEOWNERS` | LP-1, LP-2, LP-3 (guide criteria), LP-5 | Units 0 and 1 | Low | The LP-1, LP-2 and LP-5 tests and the LP-3 guide criteria pass |
| 3. Trial section and full trial | LP-4 | Units 0 to 2, and a published package for the trial job to install | Medium. The trial needs a second person | LP-4 tests pass, and the "Full trial" section of the trial record holds each case, done from the guide text |

## Testing and traceability

All tests are in `test/protection.test.ts`. They use node:test and follow the [testing rules](../rules/testing.md). Each test copies a fixture project into a temporary directory and runs real laws through the command, with the command line read from an example workflow. Each test that runs the command does so with both workflows, so each runner has its own integration test. The exceptions are the two LP-5 cases that name one runner. Tests that depend on chance set `LEXLEGIS_SEED` in the test process, never in an example workflow.

Each test also reads the shipped files as text. The package has no YAML parser and adds none, so the tests do not parse YAML. **An automated test cannot show that the code host blocks a merge.** The manual trials of Units 0 and 3 cover that. No unit tests are necessary.

| Story | Level | Test (proposed) | Key scenarios |
| --- | --- | --- | --- |
| LP-1 | Integration | `test/protection.test.ts`, "protected files" | The fixture law passes under each runner. Each protected path has the example owner, also `vitest.config.ts` and absent paths. The guide lists each path |
| LP-2 | Integration | `test/protection.test.ts`, "code owners example" | Exit 0 under each runner on the protection fixture with the example file added, and each existing protected path has the example owner. Required lines, placeholder, example owner wins over a `*` line, six needs, expected source, other hosts, no hook |
| LP-3 | Integration | `test/protection.test.ts`, "law job" | Exit 0, 1 (wallet, with the JSON file) and 2 (no laws, no JSON file) under each workflow. Required and forbidden workflow text. The two workflows differ only in the runner. Guide statements (added in Unit 2) |
| LP-4 | Integration, and manual end to end | `test/protection.test.ts`, "trial guide" | The guide has each case. The failing law gives exit 1 under each runner. A person records the host results in the trial record |
| LP-5 | Integration | `test/protection.test.ts`, "limits" | A deleted or renamed law file turns exit 1 into 0 under each runner. A changed fake and a Vitest alias each turn exit 1 into 0. The guide has each limit |

## Open items

Documented limits, allowed by [Language limits](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#language-limits):

1. A law file whose name no runner matches, a law class with no `lawTest` call in a file that has another law, and a law hidden by project code are not detected while another law remains. [ADR 0004](../adr/0004-command-runners-discovery.md) names approval of `laws/` as the only guard. A law file that the command found and that gives no record and no test gives exit code 2 ([ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10)). [`spec-law-authoring.md`](spec-law-authoring.md) and [`spec-reporting.md`](spec-reporting.md) also state this limit.

Conditional required spec change and Unit 0 questions:

2. Can the host block an approval from a code owner who pushed an earlier commit (cases A and B)? If yes, this item closes. If no, the GitHub example does not meet "the person who approves a change must not be its author" with CI enforcement for that case. This is then a required spec change: `lexlegis-spec` must say who counts as an author and what a host that checks only the last push can claim. Fallback until then: the guide states the gap, the approver checks the commit list, and the requirement does not count as met. The package adds no CI script that compares commit authors with approvers, because it ships no code that calls a host API.
3. Does a skipped or missing required `laws` check block the merge by itself? Only the three cases with approval answer this. If the answer is no, the guide states the limit and the approver duty in LP-4. If a case without approval is mergeable, the code owner review rule does not work, and the guide is not released until a host setting blocks it.

Gaps in the ADRs, for the owner to decide:

4. Decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10) and [amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10). The documentation and the example CI files show `npx --no -- lexlegis`. The trials show that `npx --no` downloads nothing, exits with 1 when the bin is not installed and keeps exit code 2, and that only the form with `--` passes every option to the command. The LP-3 tests still show exit codes 0, 1 and 2 through each example workflow.
5. Decided in the [ADR 0004 amendment](../adr/0004-command-runners-discovery.md#amendment-2026-12-10). A law file that a Vitest `exclude` removes gives exit code 2, and a Vitest configuration with `projects` gives exit code 2 ([RP-3](spec-reporting.md#rp-3-know-when-laws-did-not-run)). This PRD still protects the Vitest configuration, because an alias or a setup file in it can change a law.
6. [ADR 0004](../adr/0004-command-runners-discovery.md) says "the project configuration" without naming the files that Vitest loads. This PRD assumes `vitest.config.*` and then `vite.config.*` at the project root (APV). If Vitest 5 loads another file, such as a workspace file, it must be added to LP-1.

APV, each with the answer used above:

7. "Lexlegis configuration" in the specification means `package.json`, the lockfile, `.npmrc` and the Vitest configuration. The package has no separate lexlegis configuration file. The whole lockfile is protected, not only its lexlegis entry, because a code owners line covers a whole file.
8. The whole of `.github/` is protected, not only the law workflow.
9. The package ships examples for GitHub and npm only, with needs for other hosts and a note for other package managers. It ships no command that checks the setup.
10. The GitHub behavior in LP-2, LP-3 and LP-4, and the `*` pattern rule of LP-1.
11. Unit 1 chooses the current major versions of `actions/checkout`, `actions/setup-node` and `actions/upload-artifact`, and their commit hashes.
12. Text checks of the shipped files, together with a real command run under each runner, count as the integration test for a guide story. If the owner disagrees, the testing rules need an ADR first.
13. The fixture arrangement for a command run in a temporary project is the one of `spec-reporting.md`. If it has none, the test builds `dist/` and links the package and Vitest into the `node_modules` of the fixture. Not tried.
14. The host cases do not depend on the language. One trial repository could serve this package and the Go and PHP libraries. This PRD still needs its own record, because the files and the `*` pattern differ.

Unit 0 answers items 2 and 3. Item 6 needs an answer from the owner before Unit 1. Items 4 and 5 are closed.

## Documentation deliverables

| File | Content |
| --- | --- |
| `doc/guide/law-protection.md` | Host needs on any host, files to protect, setup for each runner, host settings, the law job, the LP-4 trial cases and the limits |
| `doc/guide/protection/CODEOWNERS` | One line for each fixed path of LP-1, with comments |
| `doc/guide/protection/laws-node.yml` | The law job for node:test |
| `doc/guide/protection/laws-vitest.yml` | The law job for Vitest |
| `doc/trials/trial-law-protection.md` | The Unit 0 and full trial record |
| `doc/trials/law-protection/CODEOWNERS`, `doc/trials/law-protection/laws.yml` | The drafts that Unit 0 used |
| `doc/documentation_index.md` | A row for this PRD, the guide and the trial record |
| `README.md` | A link to the guide |

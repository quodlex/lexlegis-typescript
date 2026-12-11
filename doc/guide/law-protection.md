# Protect laws from unapproved changes

A law is useful only while it still states the rule and still runs. The author of a change can make a failing law pass: weaken the law, rename its file so that no runner loads it, redirect a package in `package.json` or in the Vitest configuration, or edit the CI job. A coding agent that is told to "make CI green" can do the same.

The [specification](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md#protection-of-laws) requires that no change to a protected file merges without the approval of a person who is not its author, and that CI enforces this. This guide shows a setup for GitHub and npm.

**Status.** The command line of the example workflows is `npx --no -- lexlegis` ([ADR 0004 amendment 3](../adr/0004-command-runners-discovery.md#amendment-3-2026-12-10)). The GitHub behavior in this guide is not verified. Each statement about GitHub is marked "(not verified)". A trial on a real repository has not been done yet. Until it shows that GitHub blocks the merge in each case, this setup is not shown to meet the specification.

## What the host must do

On any code host, the setup needs these six things. A host that cannot enforce them does not meet the specification.

1. Each protected file has an owner, and a change to it needs the approval of an owner.
2. A branch that receives merges accepts changes only through a reviewed change request, never by a direct push or a force push, and only when the law job passed. The host accepts the law job result only from the CI system that runs it.
3. New commits remove earlier approvals. The approval must be for the most recent push.
4. The rules apply to administrators too, and nobody can bypass them.
5. A coding agent has its own identity. It is not an approver, has no administrator rights and does not use the token of a person.
6. The approver is not the author. A person who pushed a commit to a change is also its author. A change that an approver writes needs a second person. A project with one person cannot meet this.

A local git hook, such as one from `husky`, does not meet the requirement. The author can skip or remove it.

## Files to protect

| Path | Why a change matters |
| --- | --- |
| `/laws/` | The laws and their support code |
| `/package.json` | The version of lexlegis, of Vitest and of each dependency. The runner that the command selects without `--runner`. `overrides`, `imports` and `type`, which can change what a law imports and how a `.js` law file loads. Install scripts that `npm ci` runs |
| `/package-lock.json`, `/npm-shrinkwrap.json` | The exact code of lexlegis, of Vitest and of each dependency that `npm ci` installs. An entry can point a package to another source. npm uses `npm-shrinkwrap.json` first. Protect it also while it does not exist |
| `/.npmrc` | The registry, and options that npm gives to Node.js. Protect it also while it does not exist |
| `/vitest.config.*`, `/vite.config.*` | The Vitest configuration. The command keeps it. A setup file, an alias or an exclude in it can change or hide a law. Protect both names also under node:test, because a later change of runner uses them |
| `/.github/` | The law job, other workflows that can report a check with the same name, and the code owners file |
| Each script, setup file or configuration file that the law job, the Vitest configuration or a law uses | It changes what runs |

- Add each other file that the law job, the Vitest configuration or a law reads, for example a Vitest setup file or `tsconfig.json`.
- Protect the lockfile of the package manager that you use. Another package manager has another lockfile. Protect that file instead of `package-lock.json`, and change the install step of the law job.
- The paths assume one package at the root of the repository. For another layout, such as a monorepo, change the paths.
- A code owners line covers a whole file. You cannot protect one field of `package.json` or one entry of the lockfile. So each dependency change needs an approver.

## Set it up on GitHub

1. Install `@quodlex/lexlegis` as a development dependency. For laws that run under Vitest, also install `vitest` (5 or later).
2. Copy the lines of [`protection/CODEOWNERS`](protection/CODEOWNERS) to the **end** of `.github/CODEOWNERS`. A later matching line replaces an earlier one (not verified). If your code owners file is in another place, move it to `.github/`.
3. Replace `@your-org/law-approvers` with the people or the team who approve law changes. They need write access (not verified).
4. Copy the workflow of the runner that your laws use to `.github/workflows/laws.yml`: [`protection/laws-node.yml`](protection/laws-node.yml) for node:test, or [`protection/laws-vitest.yml`](protection/laws-vitest.yml) for Vitest. Set the branches that receive merges.
5. Merge these files, and let the law job run once.
6. A person, not a coding agent, turns on the host settings below.

If you already have a workflow, you can add the job to it. Keep the job name `laws` unique, and add no path filter. If you change the runner later, replace the workflow. Both Vitest configuration names stay protected.

### Host settings

A person changes these settings. They are not verified on GitHub.

1. Protect each branch that receives merges, with a branch protection rule or a ruleset. Require a pull request, require review from code owners, and require the status check `laws` to pass. Keep force pushes off.
2. In the required check setting, select GitHub Actions as the expected source of `laws` (not verified). Without this, another app or a token can possibly report a status with the same name.
3. Dismiss earlier approvals when new commits arrive, and require approval of the most recent push.
4. Apply the rules to administrators, and allow no bypass.
5. Give each coding agent an identity that is not a code owner, has no administrator rights and does not use the token of a person.
6. The approver must not be an author. It is not verified that GitHub blocks an approval from a code owner who pushed an earlier commit to the change. The approver must read the commit list and must not approve a change that holds their own commit.

The code owners file alone blocks nothing. The protection exists only when these settings are on.

## The law job

Both example workflows run `laws`, one job with no matrix. It:

- runs on `pull_request` for the protected branches;
- has read-only permission (`contents: read`) and uses no secret;
- checks out with `persist-credentials: false`;
- sets a fixed Node.js version in the workflow file, so that it needs no other protected file;
- pins each action by a full commit hash, with the version tag in a comment;
- installs with `npm ci`;
- runs `npx --no -- lexlegis --runner=<runner> --json=${{ runner.temp }}/lexlegis.json` from the project root. The `--` is needed: without it, npm reads `--runner` and `--json` as its own options and does not pass them to the command. The runner is explicit, so that a change to `package.json` alone does not change it. The report path is outside the checkout;
- uploads the JSON report with `if: ${{ !cancelled() }}`, `if-no-files-found: ignore` and a retention of 7 days.

Rules for the job:

- Make `laws` the required check.
- Keep the command in the workflow file, not in a `package.json` script.
- Add the services that the laws need, such as a disposable database.
- Add no path filter, no condition and no `continue-on-error`. Do not add `--law`, `LEXLEGIS_SEED` or `NODE_OPTIONS`: `--law` skips other laws, a fixed seed narrows the search, and `NODE_OPTIONS` can load code before the laws.
- CI uses the command, not plain `node --test` or `vitest run`. The plain runners do not detect duplicate law names, give other exit codes and write no JSON report.
- The exit code is 0 when each law passed, 1 when a law failed, and 2 when laws did not run. Exit code 1 can also mean that npx could not find or start the command. The job still fails, and the merge stays blocked. [`report.md`](report.md) explains the exit codes, the report and the limits of the command.
- The uploaded report can hold secrets or personal data. A person with read access to the repository can download it (not verified). Use test data only.
- A project with a merge queue must also run the job for the queue (not verified).

## Limits

- An approval only shows that a person accepted the change. It does not show that the law is still strong.
- Code outside the protected files can change what a law tests. Examples are a base class or a fake outside `laws/`, or an error class that now matches a rejection. A base class outside `laws/` can also lower `runs` or `maxActions`, or replace a hook.
- The code under test runs in the same process as the law. It can behave in another way under test.
- A removed law file is invisible to the command while another law remains. So is a law file whose name does not end in `.test.ts`, `.test.mts`, `.test.js`, `.test.mjs` or `.test.cjs`, and a law class with no `lawTest` call in a file that has another law. The reviewer must look for these. A law file with no `lawTest` call at all gives exit code 2.
- A Vitest configuration can replace a module with an alias or run a setup file before each law. A law file that it excludes gives exit code 2. A setup file outside the protected paths is not protected unless you add it.
- A person who controls the host settings can remove the protection. The package does not detect this.
- The host can possibly accept an approval from a person who pushed an earlier commit (not verified). The approver must check the commit list.
- An approved change to the law job can skip it or stop it from starting. The host can possibly count a skipped job as passed (not verified). The approver must reject a change that adds a condition to the law job, removes it or changes its trigger.
- The protection does not exist until the host settings are on. The code owners file alone blocks nothing.
- Because `package.json` and the lockfile are protected, each dependency change needs an approver. This includes a pull request from a dependency bot.
- The example workflows pin each action by a commit hash. A person who updates a hash must check the new version.

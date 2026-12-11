# Contributing

## Before you start

For a large change, open an issue first. To report a security problem, read [SECURITY.md](SECURITY.md) and do not open an issue. All contributors follow the [code of conduct](CODE_OF_CONDUCT.md).

You need Docker. You do not need a local Node.js. The project runs Node.js only in containers.

## Run the tests

`scripts/node.sh <node version> <command>` runs a command in a container as your user. The project supports Node.js 22, 24 and 26.

```sh
scripts/node.sh 24 npm ci
scripts/node.sh 24 npm run typecheck
scripts/node.sh 24 npm run lint
scripts/node.sh 24 npm test
scripts/node.sh 24 npm run build
```

`npm test` builds the package, then runs the unit tests, the integration tests under node:test and under Vitest, and the conformance cases. The integration tests start each runner in a child process, so one `npm test` covers both runners. Run the suites of two Node.js versions one after another, not at the same time, because each run rebuilds `dist/`. Some tests install the packed package in an empty project, so they need network access for Vitest. Before you open a pull request, run all of these on each supported Node.js version.

`scripts/db-test.sh 24` runs the tests of the PostgreSQL adapter against a server in Docker Compose, and removes the server afterwards. Also run `npm audit --omit=dev`, which must find nothing, and `npm audit --audit-level=high` for the development tools. Set `NODE_CPUS` to limit the CPUs of a container.

## Coverage

`scripts/coverage.sh 24` writes `coverage/lcov.info` for SonarQube and Codacy. `coverage/` is not committed.

Codacy analyses `src/`, `scripts/` and the CI files. `.codacy.yml` lists what it leaves out. The `codacy` workflow uploads the coverage with the secret `CODACY_PROJECT_TOKEN`.

## Mutation testing

`scripts/mutate.sh` runs Stryker in a container with a hard CPU and memory cap. Set `MUTATE_CPUS` and `MUTATE_MEM` to change the caps. Do not run Stryker on the host.

## Lint

The lint rules are in `eslint.config.js`. Fix each finding in the code. Do not weaken a test to silence a linter. An `eslint-disable-next-line <rule> -- <reason>` comment is allowed only if the code is right and the linter is wrong. It must name the rule and give the reason.

## Rules for a change

- Read the [architecture rules](doc/rules/architecture.md) and the [testing rules](doc/rules/testing.md). Follow them.
- Keep the public API small. A change to the public API needs an ADR (architecture decision record) in `doc/adr/`.
- The package follows the specification in the [`lexlegis-spec` repository](https://github.com/quodlex/lexlegis-spec), which is shared by all languages. If the package cannot follow a requirement, change the specification first.
- A behavior that depends on the test runner needs a test under node:test and under Vitest.
- For a bug fix, write a test that fails first.
- A new requirement is a user story with Given, When and Then criteria, and each story has an integration test.
- Do not add a dependency for a few lines of code. The package has no runtime dependency.
- Add each new document to the [documentation index](doc/documentation_index.md).
- Add a line to [CHANGELOG.md](CHANGELOG.md) for each change that a user can see.
- Start the commit message with a type, such as `feat:`, `fix:`, `docs:` or `test:`.
- Write documents in plain English: short sentences, active voice, no contractions.
- Do not add private names, secrets or private paths. The project is public.

## Laws are protected

A person who is not the author must approve each change to a law in `laws/`. See [Protect your laws](doc/guide/law-protection.md).

When you contribute, you agree that your work has the [MIT licence](LICENSE).

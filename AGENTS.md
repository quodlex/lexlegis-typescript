# AGENTS.md

## Project overview

lexlegis-typescript is an npm package, `@quodlex/lexlegis`, for TypeScript and JavaScript. A developer writes laws (rules that must always hold), and the package searches for a sequence of calls that breaks them. It runs laws under node:test and under Vitest, and treats both runners as equals. It is for public release and must contain no code or names from any private project.

It follows the specification in the repository `github.com/quodlex/lexlegis-spec`: [`https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md`](https://github.com/quodlex/lexlegis-spec/blob/main/doc/spec/lexlegis.md). Decisions that apply to every language are in the [specification ADRs](https://github.com/quodlex/lexlegis-spec/tree/main/doc/adr/). Decisions that apply only to TypeScript are in [`doc/adr/`](doc/adr/).

See [`doc/documentation_index.md`](doc/documentation_index.md) for all documents.

## Mandatory reading

Before you write or change code, read [`doc/rules/architecture.md`](doc/rules/architecture.md) and [`doc/rules/testing.md`](doc/rules/testing.md) in full. Before you draft or review a PRD (product requirements document) or a plan, read `doc/rules/testing.md` in full.

Each of those documents ends with a verification tag. Before you start the work, state the tag of each document that applies, exactly as written. If you cannot state a tag, read the file.

Do not change code, a PRD or a plan until you stated the tags.

## Way of working

1. Write the PRD in `doc/specs/spec-<name>.md`.
2. Write the plan in `doc/plans/plan-<name>.md`.
3. Build one phase of the plan at a time.
4. Add each new document to the documentation index.

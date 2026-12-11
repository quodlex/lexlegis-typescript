# Testing rules (mandatory)

To deviate from a rule, write a new ADR first.

## Levels

- Unit tests cover pure logic, with no test runner glue and no database. They use `node:test`.
- Integration tests run real laws through each supported test runner (node:test and Vitest), or through the `lexlegis` command.
- A behavior that depends on the test runner has an integration test for each runner.
- The [wallet case](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/wallet.md) and the [behavior cases](https://github.com/quodlex/lexlegis-spec/blob/main/doc/conformance/behavior.md) are tests of this package, under each runner. The wallet case runs in CI (continuous integration).

## PRD, user story and test

- A PRD states each requirement as a user story with Given, When and Then acceptance criteria.
- Each user story maps to at least one integration test.
- The plan has a table that maps each story to its test file.
- A phase is complete only when those tests exist and pass.

## Bug fixes

- Write a failing test first, then fix the bug.

---

**Verification tag:** `QOYEMV`

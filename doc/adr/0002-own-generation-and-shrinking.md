# ADR: Own generation and shrinking engine

## Status

ACCEPTED (2026-12-10)

## RACI

| Who | Role | RACI |
| --- | --- | --- |
| Project owner | Author and sole engineer | R, A |

## Context

The library must generate sequences with conditions and with choices that the law computes during a run. A seed from 0 to 9223372036854775807 must repeat a sequence. Shrinking must accept only the same failure and start at most 1000 runs.

`fast-check` is the common property testing library for JavaScript. Its model-based testing generates the list of commands before the run, so a condition or a choice that depends on the state during the run does not fit its shrinker. Its seed is a 32-bit integer, so it cannot take every seed that the specification allows. The Go library ([its ADR 0003](https://github.com/quodlex/lexlegis-go/blob/main/doc/adr/0003-own-generation-and-shrinking.md)) reached the same decision for the same reasons.

The skeleton of 2026-12-10 had its own engine. It found the wallet fault with seeds 1, 2, 3, 42 and 9223372036854775807, and shrank each to at most 3 steps.

## Decision

The package has its own generator and shrinker. It adds no dependency, so no interface for a generation library is needed.

### Random source

- One law execution uses one splitmix64 generator on `BigInt`, seeded with the 64-bit value of the seed. Every seed from 0 to 9223372036854775807 is ordinary.
- Without `LEXLEGIS_SEED`, the library takes a new seed for each law from `crypto.getRandomValues`, limited to 63 bits.
- The library maps the 64-bit output to a range with rejection sampling, without bias. A test holds a fixed sequence for a fixed seed, so a change is visible.

### Values

| Generator | Value |
| --- | --- |
| `Gen.int` | With a chance of 1 in 5, one of the distinct special values (both bounds, and zero if in range). Otherwise any value of the range. Both bounds must be safe integers |
| `Gen.bool` | `false` or `true` |
| `Gen.string` | 0 to 32 code points. With a chance of 1 in 5, the empty string. Each code point is printable ASCII, or with a chance of 1 in 10, one of a fixed small set of other and control characters. The result is valid UTF-16 |
| `Gen.choice` | One entry of the list |

The chances and the string rules are design choices. No measurement supports them.

### Runs

At each step the library evaluates every condition. For each action whose condition is true, it computes each choice list. An action with an empty choice list is not available. It selects one available action with equal chance, then draws each input in order. A run takes `maxActions()` steps unless it fails or no action is available.

### Shrinking

The library records each input. A choice is recorded as its position in the list. A candidate is a list of recorded steps. It runs through the same code as a search run. The library skips a candidate step if its action is not available or its position is outside the list. The candidate result holds only the steps that ran.

The library first runs the recorded steps once. If reason and error type match, it shrinks with these passes, in this order, with no random choice:

1. Remove blocks of steps, large blocks first.
2. Make each value smaller. An integer moves towards zero, or towards the bound nearest to zero. A boolean becomes `false`. A string becomes shorter, by whole code points. A choice moves to an earlier position.
3. Lower two integers by the same amount.

It repeats the passes until one full round changes nothing, or until it started 1000 candidate runs. It accepts a candidate only if the reason is the same and, for `error`, the error type is the same, and the candidate is smaller. Smaller means fewer steps, or the same number of steps and a smaller sum of distances from the shrink targets. The error type is the list of constructor names of the thrown value and of its `cause` chain, at most 100 deep. A thrown value that is not an `Error` is named by its `typeof`.

## Consequences

- The project owns and tests the generator and the shrinker.
- A seed gives the same sequence only with the same library version, law code and stored state. A function for a choice must return a stable order.
- The result is not always the shortest sequence.
- A later change of draws, passes or chances changes what a seed gives. The release notes must say so.
- `BigInt` arithmetic is slower than number arithmetic. The draws are a small part of a run that calls application code.

## Amendment (2026-12-10)

The [replay and shrinking PRD](../specs/spec-replay-shrinking.md) found gaps in this decision. These rules now apply:

- The distance of a value from its shrink target: for an integer, the absolute difference from its target. For a boolean, 1 for `true` and 0 for `false`. For a string, its length in code points. For a choice, its position. The library adds the distances as `bigint`, because the sum of safe integers can pass 2^53.
- The details of the three passes (block sizes, the order of candidates, the pair rule) are in the replay and shrinking PRD. They fix what a seed gives, so a change to them needs a release note, as a change to this ADR does.
- The pair pass moves both integers towards their own targets. It skips a pair whose values are on opposite sides of their targets.
- If reading the `cause` of an error, or its constructor name, throws, the error type gets the fixed entry `<unreadable>` and the walk stops.

#!/bin/sh
# Usage: scripts/coverage.sh <node version>
# Builds dist/ first, because fixture tests use it.
# Writes coverage/lcov.info at the repository root, for SonarQube, from the node:test suite.
set -eu

if [ "$#" -ne 1 ]; then
	echo "usage: $0 <node version>" >&2
	exit 2
fi
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"
rm -rf coverage
mkdir coverage
scripts/node.sh "$1" sh -c 'npm ci --no-audit --no-fund && npm run build && node --test --experimental-test-coverage --test-coverage-include="src/**" --test-reporter=lcov --test-reporter-destination=coverage/lcov.info --test-reporter=spec --test-reporter-destination=stdout "test/*.test.ts" "test/cli/*.test.ts" "test/conformance/*.test.ts"'

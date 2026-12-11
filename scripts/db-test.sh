#!/bin/sh
# Usage: scripts/db-test.sh <node version> [command] [arguments]
# Starts PostgreSQL with test/db/compose.yaml, runs the command (default: npm run test:db)
# through scripts/node.sh on the same network with DATABASE_URL set, then removes the server.
set -eu

if [ "$#" -lt 1 ]; then
	echo "usage: $0 <node version> [command] [arguments]" >&2
	exit 2
fi
version=$1
shift
if [ "$#" -eq 0 ]; then
	set -- npm run test:db
fi
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
compose="docker compose -f $root/test/db/compose.yaml"

trap '$compose down -v' EXIT
$compose up --wait --quiet-pull
NODE_NETWORK=lexlegis-db "$root/scripts/node.sh" "$version" \
	env DATABASE_URL=postgres://lexlegis:lexlegis-throwaway@postgres:5432/lexlegis "$@"

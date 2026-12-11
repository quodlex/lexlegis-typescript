#!/bin/sh
# Usage: scripts/mutate.sh [stryker arguments]
# Runs Stryker in a container with a hard CPU and memory cap. A mutant can loop or allocate
# without end, so both caps are needed. MUTATE_CPUS (default 4) and MUTATE_MEM (default 16g)
# change them. Node.js uses the same version as the main CI job.
set -eu
cpus="${MUTATE_CPUS:-4}"
mem="${MUTATE_MEM:-16g}"
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
exec docker run --rm --init --cpus="$cpus" --memory="$mem" --memory-swap="$mem" \
	--user "$(id -u):$(id -g)" -e HOME=/tmp -e npm_config_cache=/tmp/npm-cache \
	-e NODE_OPTIONS="--max-old-space-size=2048" \
	-v "$root:/src" -w /src node:24 npx stryker run --concurrency "$cpus" "$@"

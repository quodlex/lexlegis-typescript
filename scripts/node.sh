#!/bin/sh
# Usage: scripts/node.sh <node version> <command> [arguments]
# Runs a command in the node:<version> image, with the repository at /src.
# NODE_CPUS, if set, limits the CPUs of the container.
# NODE_NETWORK, if set, is the Docker network of the container.
set -eu

if [ "$#" -lt 2 ]; then
	echo "usage: $0 <node version> <command> [arguments]" >&2
	exit 2
fi
if [ "$(id -u)" -eq 0 ]; then
	echo "$0: run as a user that is not root" >&2
	exit 2
fi

version=$1
shift
root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)

exec docker run --rm --init ${NODE_CPUS:+--cpus="$NODE_CPUS"} ${NODE_NETWORK:+--network="$NODE_NETWORK"} \
	--user "$(id -u):$(id -g)" \
	-e HOME=/tmp -e npm_config_cache=/tmp/npm-cache -e npm_config_update_notifier=false \
	${COVERAGE_DIR:+-e COVERAGE_DIR} ${LEXLEGIS_SEED:+-e LEXLEGIS_SEED} \
	-v "$root:/src" -w /src \
	"node:$version" "$@"

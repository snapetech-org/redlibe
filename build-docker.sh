#!/usr/bin/env bash
# Build the current, reviewed checkout. Extra arguments go to docker build.
set -euo pipefail
cd "$(dirname "$0")"
revision="$(git rev-parse HEAD)"
docker build --build-arg "REDLIBE_REVISION=$revision" -t "redlibe:$revision" -t redlibe:local "$@" .

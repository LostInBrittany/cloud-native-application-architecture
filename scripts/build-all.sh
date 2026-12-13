#!/usr/bin/env bash
# Build every service image with the tags used in the docs and manifests.
# Exits non-zero on the first failure. Works from any directory.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
S="$ROOT/services"

build() { # <tag> <dir>
  echo "==> docker build -t $1 $2"
  docker build -t "$1" "$2"
}

# Usage: scripts/build-all.sh [4-challenge]
# With "4-challenge", only the Day 4 final-challenge images are built.
if [ "${1:-}" = "4-challenge" ]; then
  for svc in api-service auth-service order-service database-service notification-service; do
    build "$svc:latest" "$S/day-4/broken-production/$svc"
  done
  echo "Challenge images built."
  exit 0
fi

# Day 1
build echo-service:dev "$S/day-1/echo-service"
build service-a:dev "$S/day-1/service-a"
build service-b:dev "$S/day-1/service-b"

# Day 2
build log-service:v1 "$S/day-2/log-service-step-01"
build log-service:v2 "$S/day-2/log-service-step-06"
build log-service:v3 "$S/day-2/log-service-step-07"
build log-service:v1-php "$S/day-2/log-service-php"
build memory-grabber:latest "$S/day-2/memory_grabber"
build prime-numbers:latest "$S/day-2/prime_numbers"

# Day 3
for svc in echo-service-with-delay log-service-with-service-dependencies \
           log-service-with-timeout echo-service-with-tracing log-service-with-tracing \
           echo-service-flaky log-service-with-retries \
           log-service-with-metrics echo-service-with-metrics \
           log-service-with-otel echo-service-with-otel; do
  build "$svc:latest" "$S/day-3/$svc"
done

# Day 4
for svc in echo-service-hardened log-service-hardened echo-service-slow-start compute-service; do
  build "$svc:latest" "$S/day-4/$svc"
done
# Multi-environment demo tags (compute-service)
docker tag compute-service:latest compute-service:dev-latest
docker tag compute-service:latest compute-service:v1.2.3-rc1
docker tag compute-service:latest compute-service:v1.2.2

# Day 4 challenge (broken production)
for svc in api-service auth-service order-service database-service notification-service; do
  build "$svc:latest" "$S/day-4/broken-production/$svc"
done

echo "All images built."

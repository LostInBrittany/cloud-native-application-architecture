#!/usr/bin/env bash
# Import the images of one day into a k3d cluster.
# Usage: scripts/import-day.sh <1|2|3|4|4-challenge> <cluster-name>
# "4-challenge" imports the Day 4 final-challenge images (cluster: brokenprod).
set -euo pipefail

if [ $# -ne 2 ]; then
  echo "Usage: $0 <1|2|3|4|4-challenge> <cluster-name>" >&2
  exit 1
fi
DAY="$1"
CLUSTER="$2"

case "$DAY" in
  1) IMAGES="echo-service:dev service-a:dev service-b:dev" ;;
  2) IMAGES="log-service:v1 log-service:v2 log-service:v3 log-service:v1-php memory-grabber:latest prime-numbers:latest" ;;
  3) IMAGES="echo-service-with-delay:latest log-service-with-service-dependencies:latest
             log-service-with-timeout:latest echo-service-with-tracing:latest log-service-with-tracing:latest
             echo-service-flaky:latest log-service-with-retries:latest
             log-service-with-metrics:latest echo-service-with-metrics:latest
             log-service-with-otel:latest echo-service-with-otel:latest" ;;
  4) IMAGES="echo-service-hardened:latest log-service-hardened:latest echo-service-slow-start:latest
             compute-service:latest compute-service:dev-latest compute-service:v1.2.3-rc1 compute-service:v1.2.2" ;;
  4-challenge) IMAGES="api-service:latest auth-service:latest order-service:latest
             database-service:latest notification-service:latest" ;;
  *) echo "Day must be 1, 2, 3, 4 or 4-challenge" >&2; exit 1 ;;
esac

for image in $IMAGES; do
  echo "==> k3d image import $image -c $CLUSTER"
  k3d image import "$image" -c "$CLUSTER"
done
echo "Day $DAY images imported into cluster '$CLUSTER'."

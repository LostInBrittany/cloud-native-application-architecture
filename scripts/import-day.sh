#!/usr/bin/env bash
# Import the images of one day into a k3d cluster.
# Usage: scripts/import-day.sh <1|2|3|4|4-challenge> <cluster-name>
# "4-challenge" imports the Day 4 final-challenge images (cluster: brokenprod).
# Besides the images you built, it imports that day's third-party images (the "# @days"
# groups in scripts/images.txt) that are present in your local Docker (see prepull.sh).
# Digest-pinned images (the Bitnami Redis of Day 2) cannot be imported and are skipped.
# Missing ones are skipped with a notice: the cluster pulls them itself when needed.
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
# Third-party images of this day, from scripts/images.txt
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
current_days=""
while IFS= read -r line || [ -n "$line" ]; do
  case "$line" in
    "# @days "*) current_days=" ${line#"# @days "} "; continue ;;
    ''|'#'*) continue ;;
  esac
  case "$current_days" in *" $DAY "*) ;; *) continue ;; esac
  case "$line" in
    *@sha256:*)
      # k3d cannot import by digest reference (the cluster would not match the image by
      # its digest anyway), so digest-pinned images are pulled by the cluster itself.
      echo "--> skipping $line (pinned by digest: the cluster pulls it when needed)"
      continue ;;
  esac
  if docker image inspect "$line" >/dev/null 2>&1; then
    echo "==> k3d image import $line -c $CLUSTER"
    k3d image import "$line" -c "$CLUSTER"
  else
    echo "--> skipping $line (not in your local Docker; run scripts/prepull.sh to get it, or the cluster pulls it when needed)"
  fi
done < "$SCRIPT_DIR/images.txt"

echo "Day $DAY images imported into cluster '$CLUSTER'."

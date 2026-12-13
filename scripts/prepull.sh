#!/usr/bin/env bash
# Pull every third-party image listed in scripts/images.txt.
# Run it at home, before class, to avoid classroom network / Docker Hub rate limits.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

while IFS= read -r image || [ -n "$image" ]; do
  case "$image" in ''|'#'*) continue ;; esac
  echo "==> docker pull $image"
  docker pull "$image"
done < "$SCRIPT_DIR/images.txt"

echo "All images pulled."

#!/usr/bin/env bash
# Traffic generator for the CloudMart challenge.
# Sends sequential order requests through the gateway and prints a summary.
#
# Usage: k8s/day-4/broken-production/load-test.sh [requests] [base-url]
#   requests  number of POST /api/orders calls (default: 650)
#   base-url  gateway address (default: http://localhost:9090)
#
# Needs the port-forward to be running:
#   kubectl port-forward -n cloudmart svc/gateway 9090:80
set -u

REQUESTS="${1:-650}"
BASE_URL="${2:-http://localhost:9090}"
NAMESPACE="${NAMESPACE:-cloudmart}"

ok=0
failed=0
slow=0
start=$(date +%s)

echo "Sending $REQUESTS orders to $BASE_URL/api/orders ..."
for i in $(seq 1 "$REQUESTS"); do
  out=$(curl -s -o /dev/null -w "%{http_code} %{time_total}" --max-time 10 \
    -X POST "$BASE_URL/api/orders" \
    -H "Content-Type: application/json" \
    -d "{\"item\": \"item-$i\", \"quantity\": 1}") || out="000 10"
  code=${out%% *}
  secs=${out##* }
  if [ "$code" = "200" ]; then ok=$((ok + 1)); else failed=$((failed + 1)); fi
  if awk "BEGIN { exit !($secs > 2) }"; then slow=$((slow + 1)); fi
  if [ $((i % 100)) -eq 0 ]; then
    echo "  $i/$REQUESTS sent (ok=$ok failed=$failed)"
  fi
done
elapsed=$(( $(date +%s) - start ))

echo
echo "Done in ${elapsed}s: $ok succeeded, $failed failed, $slow slower than 2s."
echo
echo "Pod restarts and last termination reason:"
kubectl get pods -n "$NAMESPACE" \
  -o custom-columns='POD:.metadata.name,RESTARTS:.status.containerStatuses[0].restartCount,LAST:.status.containerStatuses[0].lastState.terminated.reason'

echo
echo "Memory usage per pod (needs metrics-server, bundled with k3s):"
kubectl top pods -n "$NAMESPACE" 2>/dev/null || echo "  (metrics not available yet, retry in a minute)"

[ "$failed" -eq 0 ]

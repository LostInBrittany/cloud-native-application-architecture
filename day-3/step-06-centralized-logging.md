# Step 6 – Centralized Logging

> Background: [log shipping: Fluent Bit, Loki and LogQL](./concepts.md#log-shipping-fluent-bit-loki-and-logql), [structured logging](./concepts.md#structured-logging), [correlating logs and traces](./concepts.md#correlating-logs-and-traces).

## 1. The Problem with `kubectl logs`

`kubectl logs -f my-pod` works great for one pod. But what happens at scale?

### Task 1.1: Simulating Scale

1.  Scale up your log-service:
    ```bash
    kubectl scale deployment log-service --replicas=3
    ```
2.  Send some traffic (to generate logs across random pods):
    ```bash
    for i in {1..10}; do curl localhost:8080/log; done
    ```
3.  Now try to find the logs. Which pod handled which request?
    ```bash
    kubectl get pods -l app=log-service
    # Pick one... is your log there? Maybe.
    kubectl logs log-service-xxxx-yyyy
    ```

You cannot "SSH and grep" when you have 50 microservices moving constantly across nodes.

## 2. The Solution: Log Aggregation

We need a system that:
1.  **Reads** logs from *all* containers (Stdout/Stderr).
2.  **Tags** them with metadata (Pod Name, Namespace, App Version).
3.  **Ships** them to a central database.
4.  **Lets us search/filter** efficiently.

### The Cloud Native Stack (FLG)

We will implement the **FLG Stack** (Fluent Bit, Loki, Grafana), a modern, lightweight alternative to the traditional ELK stack.

#### 1. The Collector: Fluent Bit
*   **Role**: The "Truck Driver".
*   **How it works**: Runs as a **DaemonSet** (one agent per Node). It tails the container log files in `/var/log/containers/`, parses them, adds Kubernetes metadata (e.g., "This log came from Pod X in Namespace Y"), and pushes them to Loki.
*   **Why**: It is extremely lightweight (written in C), fast, and reliable.

#### 2. The Store: Loki
*   **Role**: The "Warehouse".
*   **How it works**: A datastore optimized for logs. Unlike Elasticsearch, it **does not index the full text** of logs. Instead, it only indexes the **labels** (e.g., `app=log-service`, `env=prod`).
*   **Why**: This makes it incredibly cheap to operate and resource-efficient (perfect for Kubernetes). It behaves like "Distributed Grep".

#### 3. The Visualization: Grafana
*   **Role**: The "Dashboard".
*   **How it works**: Connects to Loki (and Prometheus) to query and visualize data.
*   **Why**: It is the industry standard for observability dashboards. It allows you to correlate logs with metrics side-by-side.

## 3. Deploying the Stack

We will use Helm to deploy Loki, Fluent Bit, and Grafana. Every value we change lives in a values file in `k8s/day-3/`: read it, then install.

> **Charts are pinned.** Observability charts change quickly, and a `helm install` without `--version` gives you whatever is latest today. This course uses exactly these versions:
>
> | Release | Chart | Chart version | App version |
> |---------|-------|---------------|-------------|
> | `loki` | `grafana-community/loki` | `22.0.1` | Loki 3.7.11 |
> | `fluent-bit` | `fluent/fluent-bit` | `0.59.0` | Fluent Bit 5.2.1 |
> | `grafana` | `grafana-community/grafana` | `15.0.0` | Grafana 13.4.0 |
>
> Steps 7 and 8 add `prometheus` (chart `31.2.0`) and `tempo` (chart `3.2.2`).
> The Grafana charts (Loki, Grafana, Tempo) moved in 2026 from the old `grafana` Helm repository to **`grafana-community`**; do not use `grafana/loki` or `grafana/grafana`.

### Task 3.1: Add Repos & Namespace

(Helm was installed in Day 1, [Step 0](../day-1/step-00-local-setup.md#4-helm-package-manager-for-kubernetes).)

1.  Add repositories:
    ```bash
    helm repo add grafana-community https://grafana-community.github.io/helm-charts
    helm repo add fluent https://fluent.github.io/helm-charts
    helm repo update
    ```
2.  Create namespace:
    ```bash
    kubectl create namespace monitoring
    ```

### Task 3.2: Install Loki (The Store)

We use the "Single Binary" mode with filesystem storage: one pod, no object storage, no caches. `k8s/day-3/loki-values.yaml`:

```yaml
# Loki in single-binary mode with filesystem storage: small enough for a laptop.
deploymentMode: SingleBinary

loki:
  auth_enabled: false
  commonConfig:
    replication_factor: 1
  storage:
    type: filesystem
  # Demo schema (tsdb, filesystem). Fine for a course, not for production.
  useTestSchema: true

singleBinary:
  replicas: 1

# Scalable-mode components, not needed in single-binary mode
backend:
  replicas: 0
read:
  replicas: 0
write:
  replicas: 0

# Components we do not need on a laptop
gateway:
  enabled: false
resultsCache:
  enabled: false
chunksCache:
  enabled: false
lokiCanary:
  enabled: false
test:
  enabled: false
```

The last block switches off everything a laptop does not need: the gateway, the two caches, the canary (a synthetic log generator) and the Helm test pod.

```bash
helm upgrade --install loki grafana-community/loki \
  --version 22.0.1 \
  --namespace monitoring \
  --values k8s/day-3/loki-values.yaml
```

**Verify Loki is running:**

```bash
# Check if the pod is running
kubectl get pods -n monitoring -l app.kubernetes.io/name=loki

# Check the logs
kubectl logs -n monitoring -l app.kubernetes.io/name=loki --tail=50

# Verify the service is available
kubectl get svc -n monitoring loki
```

You should see:
- Pod `loki-0` with status `Running` (`2/2`: Loki and a small config-reload sidecar)
- Service: `loki` on port `3100`
- Logs mentioning that Loki started

**Test Loki API:**

```bash
# Port-forward to access Loki (in the background)
kubectl port-forward -n monitoring svc/loki 3100:3100 &

# Check Loki is ready
curl http://localhost:3100/ready

# Should return: "ready"

# Stop the port-forward when you are done
kill %1
```

> `kill %1` stops the first background job of your shell. If you have several, list them with `jobs` and use the matching number. A forgotten port-forward keeps the local port busy and is a classic source of "address already in use".

### Task 3.3: Install Fluent Bit (The Agent)

Fluent Bit must send the logs it reads to Loki. `k8s/day-3/fluent-bit-values.yaml`:

```yaml
config:
  outputs: |
    [OUTPUT]
        Name loki
        Match kube.*
        Host loki.monitoring.svc
        Port 3100
        Labels job=fluentbit
        auto_kubernetes_labels on

# k3s uses containerd, not Docker, so only /var/log is needed:
# /var/log/containers/*.log are symlinks into /var/log/pods.
daemonSetVolumes:
  - name: varlog
    hostPath:
      path: /var/log

daemonSetVolumeMounts:
  - name: varlog
    mountPath: /var/log
    readOnly: true

# No helm-test pods
testFramework:
  enabled: false
```

*   `outputs` replaces the chart's default output (Elasticsearch) with Loki, and `auto_kubernetes_labels on` turns pod labels such as `app=log-service` into Loki labels.
*   Our cluster runs **containerd**, not Docker. Container logs appear as `/var/log/containers/*.log` (symlinks into `/var/log/pods`), so mounting `/var/log` is enough.

```bash
helm upgrade --install fluent-bit fluent/fluent-bit \
  --version 0.59.0 \
  --namespace monitoring \
  --values k8s/day-3/fluent-bit-values.yaml
```

Verify it's running (one pod per node, so three):

```bash
kubectl get pods -n monitoring -l app.kubernetes.io/name=fluent-bit

# Check Fluent Bit logs
kubectl logs -n monitoring -l app.kubernetes.io/name=fluent-bit --tail=50

# Look for successful connections to Loki (and no "error" lines)
kubectl logs -n monitoring -l app.kubernetes.io/name=fluent-bit | grep -i loki
```

### Task 3.4: Install Grafana (The UI)

`k8s/day-3/grafana-values.yaml`:

```yaml
persistence:
  enabled: false
adminPassword: admin
grafana.ini:
  server:
    root_url: http://localhost:8080/grafana
    serve_from_sub_path: true

# Datasources are provisioned with fixed UIDs (later steps rely on them)
datasources:
  datasources.yaml:
    apiVersion: 1
    datasources:
      - name: Loki
        type: loki
        uid: loki
        access: proxy
        url: http://loki.monitoring.svc.cluster.local:3100
        jsonData:
          # Logs -> traces: turn the trace_id field of our JSON logs into a link to Tempo.
          # "$$" escapes "$" in Grafana provisioning files (a single "$" is an env var).
          derivedFields:
            - name: trace_id
              matcherType: regex
              matcherRegex: 'trace_id\W+(\w+)'
              datasourceUid: tempo
              url: '$${__value.raw}'
      - name: Prometheus
        type: prometheus
        uid: prometheus
        access: proxy
        url: http://prometheus-server.monitoring.svc.cluster.local
      - name: Tempo
        type: tempo
        uid: tempo
        access: proxy
        url: http://tempo.monitoring.svc.cluster.local:3200
        jsonData:
          # Traces -> logs: from a span, search the Loki lines that mention its trace id.
          tracesToLogsV2:
            datasourceUid: loki
            customQuery: true
            query: '{job="fluentbit"} |= "$${__trace.traceId}"'
            spanStartTimeShift: '-5m'
            spanEndTimeShift: '5m'

# No helm-test pods
testFramework:
  enabled: false
```

**What this does:**
- `persistence.enabled: false` – No persistent storage (simplified for development).
- `adminPassword: admin` – A simple password for the `admin` user.
- `root_url` and `serve_from_sub_path` – Let Grafana work behind the Gateway at the `/grafana` path.
- `datasources` – **Provisioning**: Grafana creates these three data sources at startup, so nobody has to click through the UI. Note the fixed `uid` values (`loki`, `prometheus`, `tempo`): dashboards, links between logs and traces, and later steps refer to a data source by its UID.
- `testFramework.enabled: false` – Do not create the Helm test pod.

The two `jsonData` blocks (the Loki derived field and the Tempo `tracesToLogsV2` link) wire logs and traces together. Ignore them for now: we use them in step 8.

Prometheus and Tempo do not exist yet. Grafana does not mind: those two data sources will simply start working once we install them in steps 7 and 8.

Install Grafana:

```bash
helm upgrade --install grafana grafana-community/grafana \
  --version 15.0.0 \
  --namespace monitoring \
  --values k8s/day-3/grafana-values.yaml
```

Verify Grafana is running:

```bash
kubectl get pods -n monitoring -l app.kubernetes.io/name=grafana
```

### Task 3.5: Expose Grafana with an HTTPRoute

To access Grafana without port-forwarding, we attach an `HTTPRoute` to the `web` Gateway from step 1. The route lives in the `monitoring` namespace (next to the Grafana Service) and refers to the Gateway in `default` through `parentRefs`. This works because the Gateway listener accepts routes from all namespaces. `k8s/day-3/grafana-httproute.yaml`:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: grafana
  namespace: monitoring
spec:
  parentRefs:
    - name: web
      namespace: default
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /grafana
      backendRefs:
        - name: grafana
          port: 80
```

Apply it:

```bash
kubectl apply -f k8s/day-3/grafana-httproute.yaml
```

> The file `k8s/day-3/grafana-ingress.yaml` is the Ingress equivalent of this route. It is kept for reference only; do not apply both.

### Task 3.6: Wait

Wait for the pods (press `Ctrl+C` when everything is `Running`):

```bash
kubectl get pods -n monitoring -w
```

## 4. Accessing Grafana

We have configured Grafana to be accessible at `http://localhost:8080/grafana`.

1.  Open [http://localhost:8080/grafana](http://localhost:8080/grafana) in your browser.
2.  Login with:
    *   User: `admin`
    *   Password: `admin` (configured in the values file)
3.  Grafana then asks you to change the default password. This is a throwaway local cluster: click **Skip**.

### Task 4.1: Look at the Provisioned Data Sources

Open **Connections** → **Data sources**. Three data sources are already there (`Loki`, `Prometheus`, `Tempo`), created from the `datasources` block of our values file. Click **Loki** and scroll down: the URL is the one we wrote in the values file, and **Save & test** reports "Data source successfully connected".

### Task 4.2: Add a Data Source by Hand

Provisioning is how you would do it in a real platform (configuration as code, reproducible). The UI is still worth knowing, so let's add a fourth data source by hand, pointing at the same Loki:

1.  Click **Connections** → **Data sources**.
2.  Click **+ Add new data source**.
3.  Select **Loki**.
4.  Name: `Loki (manual)`.
5.  URL: `http://loki:3100` (Internal Kubernetes DNS: Grafana and Loki are in the same namespace).
6.  Click **Save & test**. You should see "Data source successfully connected.".

From now on, use the provisioned `Loki`. You can delete `Loki (manual)` (button at the bottom of its page): it is not part of the values file, so it would not survive a Grafana restart anyway, since we disabled persistence.

## 5. Querying Logs (LogQL)

### Task 5.1: Generate Traffic

Before querying logs, let's generate some activity to ensure we have logs to view:

```bash
# Make some requests to generate logs
for i in {1..10}; do
  curl -s http://localhost:8080/log
  sleep 1
done

# Check that logs were created
kubectl logs -l app=log-service --tail=20
```

You should see the log entries from your requests.

### Task 5.2: Query Logs in Grafana

1.  Go to **Explore** (Compass icon on the left).
2.  Ensure the data source is set to **Loki**.
3.  Select Label Filter: `app` = `log-service`.
4.  Click **Run query** (top right).

You should see logs from **all replicas** merged together, including the requests you just generated!

**Check: Fluent Bit ships logs.** This LogQL query must return lines. If it does not, look at the Fluent Bit logs from Task 3.3:

```logql
{app="log-service"}
```

You can run the same check from the terminal, without Grafana:

```bash
kubectl port-forward -n monitoring svc/loki 3100:3100 &
curl -s -G http://localhost:3100/loki/api/v1/query_range \
  --data-urlencode 'query={app="log-service"}' --data-urlencode 'limit=2'
kill %1
```

### Task 5.3: Advanced Filtering
Try these queries in the query bar:

*   **Filter by string**:
    Search for lines containing "attempt" (retries):
    ```logql
    {app="log-service"} |= "attempt"
    ```
*   **Filter by JSON field** (Since we did structured logging!):
    Filter where the method is GET:
    ```logql
    {app="log-service"} | json | method="GET"
    ```
*   **Find a Trace**:
    The OpenTelemetry services of step 8 add a `trace_id` field to their JSON logs. Once you have them running, take a trace ID and search for it:
    ```logql
    {app=~".+"} | json | trace_id="YOUR-TRACE-ID-HERE"
    ```
    In step 8 you will not even need to copy it: Grafana turns `trace_id` into a clickable link to the trace.

> You now have a production-grade logging system running locally!

---

[Next: Metrics with Prometheus](./step-07-metrics-prometheus.md)


# Step 7 – Metrics with Prometheus & Grafana

> Background: [metric types](./concepts.md#metric-types-counter-gauge-histogram), [RED and USE](./concepts.md#red-and-use), [label cardinality](./concepts.md#label-cardinality), [Prometheus and PromQL basics](./concepts.md#prometheus-scraping-and-promql-basics).

We have Logs (The "What"). Now we need Metrics (The "Trends").

## 1. The Theory: What to Measure?

When defining metrics, we use two industry-standard methodologies, each by a different author.

### 1.1 The RED Method (By Tom Wilkie)

Created by **Tom Wilkie** (Grafana Labs, formerly Weaveworks) for **request-driven services** (microservices, HTTP APIs).

*   **R**ate: The number of requests per second.
    *   *Why?* To know if traffic is spiking or dropping (DDoS? DNS issue?).
    *   *Metric*: `http_requests_total`.
*   **E**rrors: The number of failed requests per second.
    *   *Why?* To know if users are seeing 500s.
    *   *Metric*: `http_requests_total{status=~"5.."}`.
*   **D**uration: The amount of time requests take (Distribution).
    *   *Why?* To know if the system is slow (Latency).
    *   *Metric*: `http_request_duration_seconds_bucket` (a histogram).

### 1.2 The USE Method (By Brendan Gregg)

Created by **Brendan Gregg** (performance engineer) for **resources** (CPU, memory, disks, databases).

*   **U**tilization: The average time that the resource was busy doing work.
    *   *Example*: "CPU is at 90%".
*   **S**aturation: The degree to which extra work involves waiting (queueing).
    *   *Example*: "Disks are writing, but 50 operations are pending in queue".
*   **E**rrors: Count of error events.
    *   *Example*: "Out of Memory OOM Kills", "Disk Read Errors".

> **Rule of Thumb**:
> *   Monitor your APIs with **RED**.
> *   Monitor your infrastructure (pods, nodes) with **USE**.

## 2. Prometheus Architecture

Prometheus works on a **Pull Model**:

1.  **Expose**: Your application runs a tiny HTTP server (e.g., `/metrics`) returning plain text data.
2.  **Scrape**: Prometheus wakes up every 15s (configurable), calls that endpoint, and stores the result.
3.  **Query**: You use PromQL to aggregate and graph that data.

## 3. Instrumenting the Application

We need our services to count requests, time them, and expose the result. The code is already in the repo: `services/day-3/log-service-with-metrics` (the retry-enabled service plus metrics) and `services/day-3/echo-service-with-metrics` (the flaky echo service plus the same metrics code).

> If you start from a copy of another service, add the client library with `npm install --prefix services/day-3/log-service-with-metrics prom-client`. In the repo it is already in `package.json`.

### 3.1 The Metrics Code

Two metrics, defined once:

```javascript
// 2. Define Custom Metrics (RED: Rate, Errors, Duration)
const httpRequestCounter = new client.Counter({
    name: 'http_requests_total',
    help: 'Total number of HTTP requests',
    labelNames: ['method', 'route', 'status'],
});
register.registerMetric(httpRequestCounter);

const httpRequestDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});
register.registerMetric(httpRequestDuration);
```

*   `http_requests_total` is a **Counter**: a number that only goes up. It answers **R**ate and **E**rrors.
*   `http_request_duration_seconds` is a **Histogram**: it counts how many requests took less than 5 ms, 10 ms, 25 ms... (the `buckets`). It answers **D**uration. From the buckets Prometheus can compute percentiles (p95, p99) across all pods.
*   The labels are `method`, `route` and `status`. **`route` is the route pattern** (`/info`), taken from `req.route?.path`, **not the raw URL**. A label gets one time series per distinct value: `/users/1`, `/users/2`, ... would create millions of series (*label cardinality explosion*). Requests that match no route get the single value `unmatched`.
*   In `log-service` every request is caught by `app.all("*")`, so its route is always `*`. `echo-service` has real routes (`/info`, `/echo`, ...), so it shows the label at its best.
*   A request that ends **before** reaching any route also counts as `unmatched`: that includes the chaos monkey's simulated 500s in `echo-service`, which answer from a middleware.

A middleware times and counts each request when the response is finished, and an endpoint exposes the result:

```javascript
// 3. Middleware to Count and Time
app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
        // Only count interesting paths (ignore health checks to reduce noise)
        if (req.path !== '/metrics' && req.path !== '/healthz') {
            // req.route is the route pattern ("/info"), never the raw URL: a bounded label.
            const labels = {
                method: req.method,
                route: req.route?.path ?? "unmatched",
                status: res.statusCode,
            };
            httpRequestCounter.inc(labels);
            httpRequestDuration.observe(labels, Number(process.hrtime.bigint() - start) / 1e9);
        }
    });
    next();
});

// 4. Expose Endpoint
app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
});
```

### 3.2 Build & Deploy

The images `log-service-with-metrics:latest` and `echo-service-with-metrics:latest` were built by `scripts/build-all.sh` and imported by `scripts/import-day.sh 3 day3`.

> If you rebuild one (same `:latest` tag, `imagePullPolicy: IfNotPresent`), import it and restart the Deployment, otherwise the pod keeps the old image:
>
> ```bash
> docker build -t log-service-with-metrics:latest services/day-3/log-service-with-metrics
> k3d image import log-service-with-metrics:latest -c day3
> kubectl rollout restart deployment/log-service
> ```

Prometheus needs to know *where* to find metrics. We use **scrape annotations** on the pod template, in `k8s/day-3/log-service-with-metrics.yaml` and `k8s/day-3/echo-service-with-metrics.yaml`:

```yaml
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "8080"
        prometheus.io/path: "/metrics"
```

Apply both manifests (they update the existing Deployments):

```bash
kubectl apply -f k8s/day-3/log-service-with-metrics.yaml
kubectl apply -f k8s/day-3/echo-service-with-metrics.yaml
```

Check one pod serves metrics (a quick port-forward to a pod; stop it with `kill %1`):

```bash
kubectl port-forward deployment/echo-service 8081:8080 &
curl -s localhost:8081/info > /dev/null
curl -s localhost:8081/metrics | grep -E "^http_request"
kill %1
```

## 4. Deploying Prometheus

We will install a standalone Prometheus server (connected to our existing Grafana).

### 4.1 Install via Helm

The values file `k8s/day-3/prometheus-values.yaml` keeps only the Prometheus server and switches off the extra components (Alertmanager, kube-state-metrics, node-exporter, Pushgateway) to save memory. A 5s scrape interval makes testing faster:

```yaml
# Trimmed Prometheus: only the server, to fit on a laptop.
alertmanager:
  enabled: false
kube-state-metrics:
  enabled: false
prometheus-node-exporter:
  enabled: false
prometheus-pushgateway:
  enabled: false

server:
  global:
    # A 5s scrape interval makes testing faster
    scrape_interval: 5s
    scrape_timeout: 4s
```

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update

helm upgrade --install prometheus prometheus-community/prometheus \
  --version 31.2.0 \
  --namespace monitoring \
  --values k8s/day-3/prometheus-values.yaml

kubectl get pods -n monitoring -l app.kubernetes.io/name=prometheus
```

Pinned chart: `prometheus-community/prometheus` `31.2.0` (Prometheus v3.17.0). The pod `prometheus-server-...` shows `2/2` once it is ready (Prometheus and a config-reloader).

### 4.2 Check That Prometheus Scrapes Your Pod

Prometheus discovers pods through the `prometheus.io/*` annotations we added in section 3.2. Let's prove it works before touching Grafana:

```bash
kubectl port-forward -n monitoring svc/prometheus-server 9090:80 &
```

1.  Open [http://localhost:9090/targets](http://localhost:9090/targets). Under the `kubernetes-pods` job you should see your `log-service` and `echo-service` pods as `UP`.
2.  Or query it from the terminal:
    ```bash
    curl -s -G http://localhost:9090/api/v1/query --data-urlencode 'query=up{app="log-service"}'
    ```
    The result contains `"value":[...,"1"]`: `up` = `1` means the last scrape succeeded. If you see `0`, or no result, check the annotations on the pod template and that the pod really serves `/metrics` on port 8080.

When you are done, stop the port-forward:

```bash
kill %1
```

## 5. Connecting Grafana

In step 6 we provisioned Prometheus as a data source in `grafana-values.yaml`:

```yaml
- name: Prometheus
  type: prometheus
  uid: prometheus
  access: proxy
  url: http://prometheus-server.monitoring.svc.cluster.local
```

So there is nothing to add by hand: it started working as soon as Prometheus came up.

### 5.1 Check the Data Source
1.  Open Grafana: [http://localhost:8080/grafana](http://localhost:8080/grafana) (admin/admin).
2.  **Connections** → **Data sources** → **Prometheus**.
3.  Click **Save & test**. You should see "Successfully queried the Prometheus API.".

## 6. Visualizing Metrics

Generate some traffic first, so there is something to graph. We send requests to both services (`/log` reaches `log-service`, which calls `echo-service`; `/echo/info` goes to `echo-service` directly):

```bash
for i in $(seq 1 30); do
  curl -s -o /dev/null http://localhost:8080/log
  curl -s -o /dev/null http://localhost:8080/echo/info
done
```

### 6.1 Run PromQL Queries
Go to **Explore** and select **Prometheus**.

Try these queries:
*   **Current total** (raw counter value):
    ```promql
    http_requests_total
    ```
*   **Request rate per route** (the **R** of RED):
    ```promql
    sum(rate(http_requests_total[1m])) by (route)
    ```
*   **Error ratio**, the share of requests that end in a 5xx (the **E** of RED):
    ```promql
    sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m]))
    ```
*   **95th percentile latency** (the **D** of RED). `histogram_quantile` rebuilds the percentile from the buckets; we sum the buckets of all pods first, **keeping the `le` label**:
    ```promql
    histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[1m])))
    ```

> Both services are scraped, so these queries mix them. Add a selector such as `{app="log-service"}` inside the `http_requests_total` and `..._bucket` parts to look at one service. `echo-service` is flaky (about half of its requests fail), so you should see a clearly non-zero error ratio.

### 6.2 Create a RED Dashboard
Build a dashboard with exactly three panels, one per letter of RED:

1.  **Dashboards** → **New** → **New dashboard** → **Add visualization**, data source **Prometheus**.
2.  Panel **Rate** (visualization *Time series*, unit *requests/sec*):
    ```promql
    sum(rate(http_requests_total[1m])) by (route)
    ```
3.  Panel **Errors** (visualization *Stat* or *Time series*, unit *Percent (0.0-1.0)*):
    ```promql
    sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m]))
    ```
4.  Panel **Duration** (visualization *Time series*, unit *seconds*): the p95 query above.
5.  **Save** the dashboard as `RED – services`, set the time range to *Last 15 minutes*, and keep the traffic loop running to see the panels move.

---

[Next: Tracing with OpenTelemetry](./step-08-tracing-opentelemetry.md)

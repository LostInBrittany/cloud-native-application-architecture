# Step 8 – Distributed Tracing with OpenTelemetry & Tempo

> Background: [traces and spans](./concepts.md#traces-and-spans), [context propagation and traceparent](./concepts.md#context-propagation-and-traceparent), [OpenTelemetry: API, SDK and zero-code](./concepts.md#opentelemetry-api-sdk-and-zero-code-instrumentation), [OTEL variables, OTLP, Tempo and the collector](./concepts.md#otel-environment-variables-otlp-tempo-and-the-collector), [correlating logs and traces](./concepts.md#correlating-logs-and-traces).

Logs tell you *what* happened. Metrics tell you *trends*. **Tracing tells you *where* time was spent.**

## 1. The Theory: Spans and Traces

In a distributed system, a single user request often flows through multiple services. When something goes wrong (or is slow), you need to understand **the entire journey** of that request.

This is what distributed tracing solves.

### Core Concepts

*   **Trace**: The complete journey of a single request across multiple microservices.
    *   Think of it as the "story" of one request from start to finish.
    *   Each trace has a unique **Trace ID** (e.g., `8320e84729a43429e7ab369a72ad0d79`).

*   **Span**: A single unit of work within a trace.
    *   Examples: "HTTP GET /info", "SQL Query", "DNS lookup", "Function call".
    *   Spans can be nested (parent-child relationships).
    *   Each span has: a name, start time, duration, and metadata (tags, logs).

*   **Context Propagation**: The mechanism for passing the Trace ID from service A to service B.
    *   Uses HTTP headers (specifically the **W3C Trace Context** standard).
    *   The header is called `traceparent` and looks like: `00-<trace-id>-<span-id>-01`.

### Why This Matters

In Step 3 we passed the correlation ID by hand: every service had to read `X-Request-ID`, keep it, and copy it into every outgoing call. That approach:
- Required modifying every service (and every HTTP call inside it)
- Only gave us correlation, not detailed timing
- Was a convention of our own: no library or backend understands `X-Request-ID`

The W3C **`traceparent`** header is the standard replacement for that manual `X-Request-ID`. **OpenTelemetry (OTel)** reads and writes it **automatically**, and records the timing of every hop, with zero changes to your business logic.

## 2. Deploying Tempo (The Store)

Tempo is Grafana's high-volume, cost-effective trace backend.

### Task 2.1: Install Tempo

Tempo has to accept spans from our services over OTLP. gRPC (port `4317`) and HTTP (port `4318`) listen on all interfaces, so pods in other namespaces can reach them. `k8s/day-3/tempo-values.yaml`:

```yaml
# Tempo single binary, with the OTLP receivers listening on all interfaces
# so that the services in other namespaces can send spans to it.
tempo:
  receivers:
    otlp:
      protocols:
        grpc:
          endpoint: 0.0.0.0:4317
        http:
          endpoint: 0.0.0.0:4318
```

```bash
helm upgrade --install tempo grafana-community/tempo \
  --version 3.2.2 \
  --namespace monitoring \
  --values k8s/day-3/tempo-values.yaml

kubectl get pods -n monitoring -l app.kubernetes.io/name=tempo
```

Pinned chart: `grafana-community/tempo` `3.2.2` (Tempo 3.1.2). The repository `grafana-community` was added in step 6.

## 3. Zero-Code Instrumentation

OpenTelemetry for Node.js can instrument an application **without touching its code**. A package called `@opentelemetry/auto-instrumentations-node` ships a `register` module. When Node.js loads it *before* your application (`node --import ...`), it patches the libraries your code uses (HTTP, `fetch`, Express, DNS, ...), starts the OTel SDK, and exports the spans to a backend.

The whole configuration is done with **environment variables** (`OTEL_*`): the service name, where to send the data, which exporters to enable. This is a deliberate choice:
- The SDK packages and their APIs change often, and have been through several major versions. A hand-written `instrumentation.js` that builds a `NodeSDK` breaks when they rename classes (`Resource`, `SEMRESATTRS_*`, ...).
- The `OTEL_*` variables are part of the OpenTelemetry **specification**: they stay the same across SDK versions and across languages.
- Configuration lives in the Kubernetes manifest, where you already manage everything else.

### Task 3.1: The services

`services/day-3/log-service-with-otel` and `services/day-3/echo-service-with-otel` are already in the repository (they are the metrics versions plus OTel). There is nothing to copy and no `instrumentation.js` to write. What changed compared with the metrics versions:

1.  **Two dependencies** in `package.json`, pinned to exact versions: `@opentelemetry/api` (`1.10.0`) and `@opentelemetry/auto-instrumentations-node` (`0.84.1`).
2.  **The start command** loads the register module before the app. The Dockerfile:

    ```dockerfile
    FROM node:26-alpine

    WORKDIR /app

    # Install deps
    COPY package*.json ./
    RUN npm ci --omit=dev

    # Copy source
    COPY server.js ./

    ENV PORT=8080
    # These services are ES modules: without this loader hook, OpenTelemetry cannot patch
    # Express and we lose the route and middleware spans (HTTP and fetch spans still work).
    ENV NODE_OPTIONS="--experimental-loader=@opentelemetry/instrumentation/hook.mjs"
    EXPOSE 8080

    USER node

    CMD ["node", "--import", "@opentelemetry/auto-instrumentations-node/register", "server.js"]
    ```

    - `CMD ["node", "--import", "@opentelemetry/auto-instrumentations-node/register", "server.js"]` is the zero-code part. `--import` preloads a module before `server.js`.
    - Our services are ES modules (`import express from "express"`). For those, OTel needs one more hook to be able to patch Express; that is the `NODE_OPTIONS` line. Without it you still get the HTTP and `fetch` spans, but not the Express route spans. (It prints an `ExperimentalWarning` at startup; that is expected. Node.js marks `--experimental-loader` as experimental and may remove it one day, but upstream OpenTelemetry still documents it for ES modules, and its replacement `module.register()` is itself deprecated on Node 26 (DEP0205). So the course keeps the flag for now.)
3.  **One line in the logs**: the `trace_id` of the active span is added to every JSON log line, so that a log line can be linked to its trace:

    ```javascript
    import { trace } from "@opentelemetry/api";
    // ...
    trace_id: trace.getActiveSpan()?.spanContext().traceId,
    ```

    `@opentelemetry/api` is the small, stable API package: it only reads the span that the auto-instrumentation has created. Outside a request, or if OTel is disabled, `getActiveSpan()` returns `undefined` and the field is simply left out.

At startup you may also see a `MetadataLookupWarning`: the OTel resource detectors try to reach a cloud metadata server that does not exist on your laptop. It is harmless.

Build and import both images:

```bash
docker build -t log-service-with-otel:latest services/day-3/log-service-with-otel
docker build -t echo-service-with-otel:latest services/day-3/echo-service-with-otel
k3d image import log-service-with-otel:latest echo-service-with-otel:latest -c day3
```

(`scripts/build-all.sh` and `scripts/import-day.sh 3 day3` already did this for you in step 1.)

## 4. Deploying the OTel Services

The manifests `k8s/day-3/log-service-with-otel.yaml` and `k8s/day-3/echo-service-with-otel.yaml` are the metrics manifests with the new image and the OTel variables. Compare with `diff k8s/day-3/log-service-with-metrics.yaml k8s/day-3/log-service-with-otel.yaml`. The `env` entries added to `log-service`:

```yaml
            - name: OTEL_SERVICE_NAME
              value: "log-service"
            - name: OTEL_EXPORTER_OTLP_ENDPOINT
              value: "http://tempo.monitoring.svc.cluster.local:4317"
            - name: OTEL_EXPORTER_OTLP_PROTOCOL
              value: "grpc"
            - name: OTEL_TRACES_EXPORTER
              value: "otlp"
            - name: OTEL_METRICS_EXPORTER
              value: "none"
            - name: OTEL_LOGS_EXPORTER
              value: "none"
            - name: OTEL_NODE_DISABLED_INSTRUMENTATIONS
              value: "fs"
```

(`echo-service` has the same block, with `OTEL_SERVICE_NAME` set to `echo-service`.)

| Variable | Value | Why |
|----------|-------|-----|
| `OTEL_SERVICE_NAME` | `log-service` / `echo-service` | The name shown in Tempo. We use the Deployment name. |
| `OTEL_EXPORTER_OTLP_ENDPOINT` | `http://tempo.monitoring.svc.cluster.local:4317` | Tempo's OTLP receiver, in the `monitoring` namespace. |
| `OTEL_EXPORTER_OTLP_PROTOCOL` | `grpc` | Port `4317` speaks OTLP over gRPC (`4318` is HTTP). |
| `OTEL_TRACES_EXPORTER` | `otlp` | Send traces to the OTLP endpoint. |
| `OTEL_METRICS_EXPORTER` | `none` | Metrics already go to Prometheus (step 7). |
| `OTEL_LOGS_EXPORTER` | `none` | Logs already go to Loki through Fluent Bit (step 6). |
| `OTEL_NODE_DISABLED_INSTRUMENTATIONS` | `fs` | No noisy file-system spans. |

Apply them (the images use `:latest` with `IfNotPresent`, so restart the Deployments if they were running an older image):

```bash
kubectl apply -f k8s/day-3/log-service-with-otel.yaml -f k8s/day-3/echo-service-with-otel.yaml
kubectl rollout restart deployment/log-service deployment/echo-service
kubectl rollout status deployment/log-service
kubectl rollout status deployment/echo-service
```

## 5. Visualizing in Grafana

### Task 5.1: Check the Tempo Data Source

Tempo was provisioned in `grafana-values.yaml` (step 6), with the fixed UID `tempo`. Open **Connections** → **Data sources** → **Tempo** and click **Save & test**: you should see "Data source is working".

### Task 5.2: Generate Traffic and Explore

1.  **Generate some requests**:
    ```bash
    for i in {1..5}; do curl localhost:8080/log; sleep 1; done
    ```

2.  **Check that Tempo receives spans** (without Grafana):
    ```bash
    kubectl port-forward -n monitoring svc/tempo 3200:3200 &
    curl -s "http://localhost:3200/api/search?limit=5"
    curl -s "http://localhost:3200/api/search/tag/service.name/values"
    kill %1
    ```
    The first call lists recent traces (`traceID`, `rootServiceName`, `durationMs`). Prometheus scrapes `/metrics` every 5 s, so the list also contains `GET /metrics` traces: ignore them. The second must contain both `log-service` and `echo-service`. If the list is empty, wait about 15 seconds after the requests and retry; if it stays empty, check `kubectl logs deploy/log-service` for OpenTelemetry errors and that `OTEL_EXPORTER_OTLP_ENDPOINT` points to `tempo.monitoring.svc.cluster.local:4317`.

3.  **Explore traces in Grafana** ([http://localhost:8080/grafana](http://localhost:8080/grafana)):
    *   Go to **Explore** and select the **Tempo** data source
    *   Use the **Search** query type, with **Service Name** `log-service`
    *   Click on a trace to open it

### Task 5.3: Reading the Waterfall

Open a trace. You will see spans from **both** services in one trace. The shape is roughly:

```
log-service: GET *                       (HTTP server span)
  ├─ middleware / request handler - *    (Express spans)
  └─ GET                                 (fetch: the call to echo-service)
      └─ echo-service: GET /info         (HTTP server span, same trace id)
          └─ request handler - /info     (Express route span)
```

*Illustrative: the exact spans and their durations depend on your machine and on the library versions.* Look for:

1.  **One trace id, two services**: the `echo-service` span is a **child** of the `log-service` client span. That is context propagation (`traceparent`) at work.
2.  **Express spans**: the route (`request handler - /info`) and the middleware chain of each service.
3.  **Retries**: `echo-service` fails 50% of its requests on purpose (the chaos monkey). When `log-service` retries (step 4), you see several `GET` client spans inside the same trace.
4.  **Errors**: a failed call is marked with an error status in the span.

### Task 5.4: Experiment

1.  **Simulate a slow dependency**: set `SIMULATE_DELAY_MS` on echo-service (this restarts its pod):
    ```bash
    kubectl set env deployment/echo-service SIMULATE_DELAY_MS=2000
    ```
    Generate requests and observe how the waterfall changes: the delay appears in the `echo-service` span, and the `log-service` span is as long as the sum.
    Put it back with `kubectl set env deployment/echo-service SIMULATE_DELAY_MS=0`.

2.  **Look at failures**: the chaos monkey makes some `echo-service` calls fail. In Tempo, search with **Status** = `error` and open one.

3.  **Scale log-service**:
    ```bash
    kubectl scale deployment/log-service --replicas=3
    ```
    Different pods handle different requests, and tracing works across all of them.

---

## 6. How Context Propagation Works Under the Hood

When log-service makes a request to echo-service, OpenTelemetry automatically:

1.  **In log-service** (outgoing request):
    - Creates a child span for the HTTP request
    - Injects the `traceparent` header into the request, like `traceparent: 00-8320e84729a43429e7ab369a72ad0d79-129a46b88fd4fdf0-01`
    - Format: `<version>-<trace-id>-<parent-span-id>-<trace-flags>`

2.  **In echo-service** (incoming request):
    - Extracts the `traceparent` header
    - Creates a span with the **same trace id**, and the received span id as parent
    - All the work in echo-service is now part of the same trace

You can see the proof in the logs. Both services write the same `trace_id` for one request:

```bash
kubectl logs deploy/log-service --tail=5
kubectl logs deploy/echo-service --tail=5
```

(The old debug line that printed all request headers is gone: the `trace_id` field replaces it.)

---

## 7. The Three Pillars in Action

| Pillar | Tool | Purpose | Example Question |
|--------|------|---------|-----------------|
| **Logs** | Loki | What happened? | What error message did the service log? |
| **Metrics** | Prometheus | How often? How much? | What's the request rate? Is memory increasing? |
| **Traces** | Tempo | Where did time go? | Why is this request slow? |

## 8. The Correlation Demo: Logs to Traces and Back

The three pillars are most useful when you can jump from one to another. Two settings in `k8s/day-3/grafana-values.yaml` (step 6) make this work, and both rely on the fixed data source UIDs:

```yaml
        jsonData:
          # Logs -> traces: turn the trace_id field of our JSON logs into a link to Tempo.
          # "$$" escapes "$" in Grafana provisioning files (a single "$" is an env var).
          derivedFields:
            - name: trace_id
              matcherType: regex
              matcherRegex: 'trace_id\W+(\w+)'
              datasourceUid: tempo
              url: '$${__value.raw}'
```

On the **Loki** data source: a *derived field* extracts the `trace_id` from every log line and turns it into a link to the data source with UID `tempo`.

```yaml
        jsonData:
          # Traces -> logs: from a span, search the Loki lines that mention its trace id.
          tracesToLogsV2:
            datasourceUid: loki
            customQuery: true
            query: '{job="fluentbit"} |= "$${__trace.traceId}"'
            spanStartTimeShift: '-5m'
            spanEndTimeShift: '5m'
```

On the **Tempo** data source: `tracesToLogsV2` adds a *Logs for this span* button that runs a Loki query filtered on the trace id, in the data source with UID `loki`.

Now try the round trip:

1.  Generate traffic: `for i in {1..5}; do curl localhost:8080/log; sleep 1; done`
2.  In **Explore**, pick **Loki** and run `{app="log-service"} |= "trace_id"`.
3.  Expand a log line. The `trace_id` field has a **Tempo** link: click it. The trace opens in a split view, with the spans of both `log-service` and `echo-service`.
4.  In the trace, click a span and use **Logs for this span** (or the logs icon at the top of the span). Loki opens with the log lines of **both services** for that request.

That is the "Holy Grail" from step 5: an error in the logs leads to the full request path, and the request path leads back to the logs.

---

[Next: Debugging Challenge](./step-09-debugging.md)

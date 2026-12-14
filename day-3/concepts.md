# Day 3 – Concepts Companion

This page explains, in one place, the ideas you need for the Day 3 hands-on steps. Read it before class, or dip into it when a step uses a word you do not know. It assumes you know the Day 1 and Day 2 basics (Pods, Services, labels, probes); where Day 3 builds on one of them, the entry links back to the [Day 1 companion](../day-1/concepts.md) or the [Day 2 companion](../day-2/concepts.md).

Each entry follows the same shape: what it is, why it matters, where you will see it today, common pitfalls, and where to go further. The entries come in the order the day uses them: first routing (step 1), then resilience (steps 2 to 4), then observability (steps 5 to 8), then debugging (step 9).

## Table of contents

1. [Ingress and Ingress controllers](#ingress-and-ingress-controllers)
2. [Gateway API: GatewayClass, Gateway and HTTPRoute](#gateway-api-gatewayclass-gateway-and-httproute)
3. [Path rewriting with URLRewrite](#path-rewriting-with-urlrewrite)
4. [ingress-nginx retirement and Traefik on k3s](#ingress-nginx-retirement-and-traefik-on-k3s)
5. [Cascading failure and graceful degradation](#cascading-failure-and-graceful-degradation)
6. [Timeouts and overall deadlines](#timeouts-and-overall-deadlines)
7. [Retries, exponential backoff and jitter](#retries-exponential-backoff-and-jitter)
8. [Idempotency](#idempotency)
9. [Retry amplification](#retry-amplification)
10. [Circuit breakers (concept only)](#circuit-breakers-concept-only)
11. [Correlation IDs](#correlation-ids)
12. [Monitoring, observability and the three pillars](#monitoring-observability-and-the-three-pillars)
13. [Structured logging](#structured-logging)
14. [Log shipping: Fluent Bit, Loki and LogQL](#log-shipping-fluent-bit-loki-and-logql)
15. [Metric types: counter, gauge, histogram](#metric-types-counter-gauge-histogram)
16. [RED and USE](#red-and-use)
17. [Label cardinality](#label-cardinality)
18. [Prometheus: scraping and PromQL basics](#prometheus-scraping-and-promql-basics)
19. [Traces and spans](#traces-and-spans)
20. [Context propagation and traceparent](#context-propagation-and-traceparent)
21. [OpenTelemetry: API, SDK and zero-code instrumentation](#opentelemetry-api-sdk-and-zero-code-instrumentation)
22. [OTEL environment variables, OTLP, Tempo and the collector](#otel-environment-variables-otlp-tempo-and-the-collector)
23. [Correlating logs and traces](#correlating-logs-and-traces)
24. [A debugging methodology](#a-debugging-methodology)

---

## Ingress and Ingress controllers

**What it is:** A **reverse proxy** sits at the edge of the cluster and forwards incoming HTTP requests to the right Service. An **Ingress** is the Kubernetes object that holds the routing rules (host and path to Service). On its own it does nothing: an **Ingress controller** (a program running in the cluster) reads the Ingress objects and configures a real proxy. Think of the Ingress as the seating plan and the controller as the maître d' who follows it.

**Why it matters:** A Service of type `LoadBalancer` per application means one external address and, in a cloud, one bill per application. One entry point with L7 (HTTP) routing, TLS termination and a single address is cheaper and easier to secure. A Service routes raw TCP/UDP (L4); an Ingress understands paths and hostnames (L7).

**How you'll see it today:** [Step 1, section 1.4](./step-01-ingress-basics.md#14-create-an-ingress) applies `k8s/day-3/ingress.yaml`, with `ingressClassName: traefik`. `curl localhost:8080/whoami` reaches the `whoami` Service through the controller. Day 1 background: [ClusterIP, NodePort and LoadBalancer, and host ports](../day-1/concepts.md#clusterip-nodeport-and-loadbalancer-and-host-ports), [Services and EndpointSlices](../day-1/concepts.md#services-and-endpointslices).

**Common pitfalls:**

* Creating an Ingress and expecting it to work with no controller installed (or with the wrong `ingressClassName`): nothing reads it.
* `curl: (52) Empty reply from server` right after cluster creation usually means Traefik is not `Running 1/1` yet ([step 1, section 1.2](./step-01-ingress-basics.md#12-cluster-setup)).

**Go further:** [Ingress – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/ingress/)

## Gateway API: GatewayClass, Gateway and HTTPRoute

**What it is:** The **Gateway API** is the successor of Ingress. It splits one overloaded object into three, each owned by a different role:

```text
 Platform vendor          Cluster operator            Application team
 ┌──────────────┐        ┌──────────────────┐        ┌──────────────────────┐
 │ GatewayClass │◄───────│     Gateway      │◄───────│      HTTPRoute       │
 │  "traefik"   │        │ web: listener    │        │ /echo → echo-service │
 │ (which       │        │ http, port 8000  │        │ /log  → log-service  │
 │ controller)  │        │ allowedRoutes    │        │ parentRefs: web      │
 └──────────────┘        └──────────────────┘        └──────────────────────┘
   "what exists"           "where traffic enters"       "how my app is routed"
```

A **GatewayClass** names a controller implementation. A **Gateway** is an entry point: listeners with a protocol and a port, and a rule about which namespaces may attach routes (`allowedRoutes`). An **HTTPRoute** holds the matching rules and backends, and attaches to a Gateway with `parentRefs`. Because routes live in the application's own namespace, a team can change its routing without touching the shared Gateway.

**Why it matters:** With Ingress, everything beyond host and path (rewrites, header matches, traffic splitting, timeouts) lived in controller-specific annotations that did not port from one controller to another. In the Gateway API those are part of the standard `HTTPRoute`. The role split also gives you a clean permission model: RBAC can let a team edit its HTTPRoutes while only operators edit Gateways.

**How you'll see it today:** [Step 1, section 3.3](./step-01-ingress-basics.md#33-create-the-gateway) applies `k8s/day-3/gateway.yaml` (Gateway `web` in `default`, listener port `8000`, `allowedRoutes.namespaces.from: All`) and [section 3.4](./step-01-ingress-basics.md#34-create-the-httproute) the HTTPRoute. `kubectl get gateway web` should show `PROGRAMMED True`; `kubectl describe httproute day3-routes` shows the `Accepted` and `ResolvedRefs` conditions. In [step 6](./step-06-centralized-logging.md#task-35-expose-grafana-with-an-httproute) a route in the `monitoring` namespace attaches to the Gateway in `default`.

**Common pitfalls:**

* The listener port (`8000`) is the port of Traefik's `web` entrypoint **inside the Traefik pod**, not the host port `8080` you `curl`. The k3d load balancer maps host `8080` to cluster port `80`, which leads to `8000`.
* A route in another namespace is silently ignored if the Gateway's `allowedRoutes` does not allow it. Read the route's `Accepted` condition.
* Applying both the Ingress and the HTTPRoute for the same paths: delete one ([step 1, section 3.2](./step-01-ingress-basics.md#32-delete-the-ingress)).

**Go further:** [Gateway API – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/gateway/) · [Security model and roles – gateway-api.sigs.k8s.io](https://gateway-api.sigs.k8s.io/concepts/security-model/)

## Path rewriting with URLRewrite

**What it is:** When a route matches the prefix `/echo`, the proxy by default forwards the path **unchanged**, so the backend sees `/echo/info`. A **rewrite** changes the path before forwarding. In an `HTTPRoute` this is the `URLRewrite` filter with `ReplacePrefixMatch: /`, which turns `/echo/info` into `/info`.

**Why it matters:** Applications should not know under which public prefix they are published. The gateway adapts the outside URL to what the service expects. The standard Ingress API cannot express this, which is exactly why teams ended up with proprietary annotations.

**How you'll see it today:** [Step 1, section 1.5](./step-01-ingress-basics.md#15-test-it) shows `curl -i localhost:8080/echo/info` returning a 404 **from echo-service** with the Ingress, and working with the HTTPRoute (section 3.4). Every later step relies on it.

**Common pitfalls:**

* Reading the 404 as "the proxy cannot find the route". The body comes from `echo-service`: the route matched, the path was wrong.
* Forgetting that the rewrite applies only to the rule that has the filter (`/echo`), not to the others.

**Go further:** [HTTP redirects and rewrites – gateway-api.sigs.k8s.io](https://gateway-api.sigs.k8s.io/guides/http-redirect-rewrite/)

## ingress-nginx retirement and Traefik on k3s

**What it is:** `ingress-nginx` was the most widely used Ingress controller. The Kubernetes project announced its retirement: best-effort maintenance until March 2026, then no further releases, bug fixes or security updates. Existing installs keep running, but nobody patches them. The Ingress API itself is **frozen** (it still works and is not being removed, but gets no new features), and the project recommends the Gateway API for new work. k3s bundles **Traefik** as its controller; Traefik v3 supports the Gateway API, but its Gateway provider is **off by default** and is turned on with a `HelmChartConfig`.

**Why it matters:** Choosing a controller is a long-term dependency. A retired one is a security risk and a migration project. Moving to the Gateway API also makes you less tied to one controller, since the objects are standard.

**How you'll see it today:** [Step 1, section 2](./step-01-ingress-basics.md#2-why-gateway-api) tells the story; [section 3.1](./step-01-ingress-basics.md#31-enable-the-gateway-provider-in-traefik) applies `k8s/day-3/traefik-gateway-config.yaml`, after which `kubectl get gatewayclass` must show the `traefik` class as `ACCEPTED True`.

**Common pitfalls:**

* Seeing an empty `kubectl get gatewayclass` right after applying the config: Traefik is restarting through a Helm job, wait a few seconds.
* Treating "frozen" as "removed". Ingress keeps working; it just stops evolving.

**Go further:** [Ingress NGINX retirement – kubernetes.io](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/) · [Customizing packaged components with HelmChartConfig – docs.k3s.io](https://docs.k3s.io/helm)

## Cascading failure and graceful degradation

**What it is:** In a monolith a function call is fast and reliable. Across a network a call can be slow or never return. If service A calls a slow service B with no limit, A's requests pile up waiting, its resources fill, and A becomes unresponsive too: a **cascading failure** spreads backwards through the call chain. **Graceful degradation** is the opposite design choice: when a non-essential dependency fails, answer with a poorer result (here, without the enrichment data) instead of an error. Like a shop whose card reader is down: it still serves you, cash only.

**Why it matters:** One slow helper must not take the main service down. Deciding up front *what the answer looks like without the dependency* is a product decision as much as a technical one.

**How you'll see it today:** [Step 2, section 2.2](./step-02-graceful-degradation.md#22-verify-the-cascading-latency): `time curl localhost:8080/log` takes 3+ seconds because `echo-service` has `SIMULATE_DELAY_MS=3000`. After the fix, [section 3.3](./step-02-graceful-degradation.md#33-verify) answers `200 OK` in about 1 second with `"degraded": true` in the `enrichment` field.

**Common pitfalls:**

* Degrading silently. Flag it (`degraded: true`) and log it, otherwise you never learn the dependency is broken.
* Reading the HTTP status as the health signal: a degraded answer is still `200`, so look at the field and the logs.

**Go further:** [Addressing cascading failures – sre.google](https://sre.google/sre-book/addressing-cascading-failures/)

## Timeouts and overall deadlines

**What it is:** A **timeout** is a limit on how long you wait for something. Node's `fetch` has none by default; you cancel it with an `AbortSignal`. In [step 2](./step-02-graceful-degradation.md#3-the-timeout-pattern) you build the signal by hand (`AbortController` plus a timer); in [step 4, section 1.4](./step-04-retry-strategies.md#14-two-timeouts-not-one) you use `AbortSignal.timeout(ms)`, which creates the signal and its timer in one call and fails with a `TimeoutError`. When you retry, you need **two** limits: a **per-attempt timeout** (how long one try may take) and an **overall deadline** (how long the whole call, backoff sleeps included, may take).

**Why it matters:** The per-attempt timeout stops one hung call from holding your resources. The overall deadline stops retries from making the user wait ever longer: without it 4 attempts of 1 s plus backoff would exceed 4 seconds. The deadline also answers "how long is the caller willing to wait?", which is a budget you pass down, not an afterthought.

**How you'll see it today:** [Step 4, section 3.1](./step-04-retry-strategies.md#31-exponential-backoff--jitter--two-timeouts) builds one fresh `AbortSignal.timeout(Math.min(PER_ATTEMPT_TIMEOUT_MS, remaining))` per attempt. [Step 4, section 4.1](./step-04-retry-strategies.md#41-watch-the-deadline-work) sets `SIMULATE_DELAY_MS=5000` and `time curl` returns after about 3 seconds.

**Common pitfalls:**

* Sharing one signal across attempts: once an `AbortSignal` has fired it stays fired, so every later attempt fails instantly. Create a new one per attempt.
* Forgetting `clearTimeout` in the hand-made version, which leaves a timer behind after a successful call.
* Retrying after the overall deadline is spent: the caller is waiting, stop.

**Go further:** [AbortSignal.timeout – nodejs.org](https://nodejs.org/api/globals.html#abortsignaltimeoutdelay) · [Handling overload – sre.google](https://sre.google/sre-book/handling-overload/)

## Retries, exponential backoff and jitter

**What it is:** Many failures are transient (a packet loss, a pod restarting), so trying again often works. But how you retry matters. Retrying instantly multiplies the load on an already struggling service. **Exponential backoff** waits longer after each failure (here 100, 200, 400 ms). **Jitter** adds a little randomness (here 0 to 50 ms) so that many clients that failed together do not all retry at the same instant, the **thundering herd**. Also decide *what* to retry: 5xx answers and network errors yes, 4xx answers no (a bad request stays bad).

**Why it matters:** A good retry policy hides small glitches from users. A bad one turns a small glitch into an outage. With a 50 % failure rate and 4 attempts, only 1 request in 16 (about 6 %) fails every attempt, instead of 1 in 2 (assuming each attempt fails independently, which real failures often do not).

**How you'll see it today:** [Step 4, section 3.1](./step-04-retry-strategies.md#31-exponential-backoff--jitter--two-timeouts) has the `fetchWithRetry` loop. [Section 4 of step 4](./step-04-retry-strategies.md#4-deploy-and-verify) counts `enriched` versus `degraded` out of 20 requests, and the log lines show `Attempt #1 failed ... Retrying in 123ms...`.

**Common pitfalls:**

* Retrying without a delay, or with the same delay everywhere (no jitter).
* Retrying 4xx answers.
* Forgetting `await response.body?.cancel()` before retrying, which keeps the connection busy.

**Go further:** [Handling overload – sre.google](https://sre.google/sre-book/handling-overload/)

## Idempotency

**What it is:** An operation is **idempotent** if doing it twice has the same effect as doing it once. `GET` is. `POST /payments` is not: if the first attempt reached the server but the answer was lost, the retry charges the customer twice. To retry non-idempotent calls safely, the client sends an **idempotency key** (a unique ID per logical operation) and the server uses it to recognise and ignore duplicates.

**Why it matters:** Retries are only correct for idempotent calls. The client cannot tell "the request never arrived" from "it arrived but the reply was lost", so every retry may duplicate work.

**How you'll see it today:** The theory box in [step 4, section 1.4](./step-04-retry-strategies.md#14-two-timeouts-not-one). Our dependency call is `GET /info`, a read, so the retry loop is safe.

**Common pitfalls:**

* Assuming "it failed, so nothing happened". A timeout means "unknown outcome".
* Adding retries to a library or proxy without checking which methods it retries.

**Go further:** [Idempotent methods – RFC 9110](https://datatracker.ietf.org/doc/html/rfc9110#name-idempotent-methods)

## Retry amplification

**What it is:** Retries multiply across layers. If A calls B and B calls C, and each layer makes 4 attempts (1 plus 3 retries), one user request can become 4 x 4 = 16 calls to C, and 64 with one more layer.

**Why it matters:** The service that is failing is hit hardest exactly when it can least afford it, which can turn a brief problem into a sustained outage. This is why you retry in **one** layer only (usually closest to the user), keep the number of retries small, and always bound the total time with a deadline.

**How you'll see it today:** The theory box in [step 4](./step-04-retry-strategies.md#14-two-timeouts-not-one). In our setup only `log-service` retries; `echo-service` has no dependency of its own.

**Common pitfalls:**

* Retries configured independently in the app, the client library and the proxy, without anyone adding them up.
* Counting only "retries" and forgetting the first attempt (3 retries is 4 calls).

**Go further:** [Addressing cascading failures – sre.google](https://sre.google/sre-book/addressing-cascading-failures/)

## Circuit breakers (concept only)

**What it is:** A **circuit breaker** is a safety fuse for calls to a dependency. After enough consecutive failures it **opens**: calls fail immediately, without even trying the dependency. After a pause it goes **half-open** and lets one trial request through. If that works the breaker closes again; otherwise it stays open.

**Why it matters:** It protects the dependency from a flood of retries while it recovers, and protects the caller from wasting time and threads on calls that will fail anyway. It complements timeouts and retries rather than replacing them.

**How you'll see it today:** Only as a theory box in [step 4](./step-04-retry-strategies.md#14-two-timeouts-not-one) and in the [summary](./step-10-summary.md). The course does **not** build one. Service meshes and client libraries provide it.

**Common pitfalls:**

* Thinking you built one: the retry loop with a deadline is not a breaker, because it still tries every time.
* Not deciding what the caller does while the breaker is open. Usually the answer is the same degraded response as in step 2.

**Go further:** [Addressing cascading failures – sre.google](https://sre.google/sre-book/addressing-cascading-failures/)

## Correlation IDs

**What it is:** A **correlation ID** is a unique value attached to one user request and passed along every hop, so that all log lines about that request, in all services, can be found with one search. In [step 3](./step-03-distributed-tracing.md) you build it by hand: read the `X-Request-ID` header if present, otherwise generate one with `crypto.randomUUID()`, put it in every log line and copy it into the outgoing call. Think of the number on a parcel that every depot scans.

**Why it matters:** With several services and several replicas, "which log lines belong to this failing request?" is otherwise unanswerable. It is the cheapest form of tracing. It also shows the limits of doing it by hand: every service must remember to forward it, `X-Request-ID` is only our own convention so no tool understands it, and it says *which* logs belong together but not *how long* each hop took. Step 8 replaces it with the standard `traceparent` header.

**How you'll see it today:** [Step 3, section 4](./step-03-distributed-tracing.md#4-verify): `curl -H "X-Request-ID: demo-123" localhost:8080/log`, then `kubectl logs -l app=log-service` and `kubectl logs -l app=echo-service` both show `"traceId":"demo-123"`. [Step 1, section 3.5](./step-01-ingress-basics.md#35-test-it) notes that Traefik adds no request ID, so our services generate their own.

**Common pitfalls:**

* Forgetting the header in one outgoing call: the chain is broken from there on.
* Logging the ID in some lines but not others.
* Trusting an ID from outside without thinking: a client can send any value.

**Go further:** [Trace context – w3.org](https://www.w3.org/TR/trace-context/)

## Monitoring, observability and the three pillars

**What it is:** **Monitoring** tells you *that* something is wrong against questions you prepared ("is CPU high?"). **Observability** lets you ask *why*, including questions you did not foresee. It rests on three kinds of data: **logs** (discrete events, the "what"), **metrics** (aggregated numbers over time, the "trends") and **traces** (the path of one request through the system, the "where"). Their costs differ: log volume grows with traffic, a metric series has a constant size, and traces are usually sampled.

**Why it matters:** In Kubernetes pods are short-lived, IPs change and one request crosses many pods, so "SSH and grep" no longer works. Logs vanish with the pod, metrics need discovery, and context is lost between hops. Each pillar answers a different question, and they are most useful when you can jump from one to the next (alert, dashboard, log line, trace).

**How you'll see it today:** [Step 5](./step-05-three-pillars.md) is the theory step. [Steps 6, 7 and 8](./step-06-centralized-logging.md) deploy one pillar each (Loki, Prometheus, Tempo), all viewed in Grafana at `localhost:8080/grafana`.

**Common pitfalls:**

* Treating the pillars as alternatives. Metrics tell you something is wrong, logs tell you what, traces tell you where.
* Collecting everything "just in case" without a way to query it.

**Go further:** [Observability primer – opentelemetry.io](https://opentelemetry.io/docs/concepts/observability-primer/) · [Monitoring distributed systems – sre.google](https://sre.google/sre-book/monitoring-distributed-systems/)

## Structured logging

**What it is:** A **structured log** is a machine-readable record, usually one JSON object per line, instead of free text. `{"level":"info","event":"login_failed","userId":123}` can be filtered by field; `[INFO] User 123 login failed` needs a regex. In containers, services write to **stdout**, and the platform collects it. Day 3 services already log JSON with `timestamp`, `msg`, `traceId` (and later `trace_id`), `method` and `path`.

**Why it matters:** Structure turns logs from text you read into data you query. The same trace or request ID field is what lets you search across services, and later link a log line to a trace.

**How you'll see it today:** [Step 3, section 1](./step-03-distributed-tracing.md#1-log-service-the-initiator) logs `JSON.stringify(context)` per request. [Step 6, task 5.3](./step-06-centralized-logging.md#task-53-advanced-filtering) filters by field with `{app="log-service"} | json | method="GET"`.

**Common pitfalls:**

* Mixing JSON and plain-text lines in the same stream: some will not parse.
* Logging secrets or full request headers. The step comments out `headers` to reduce noise (and risk).

**Go further:** [Logs – opentelemetry.io](https://opentelemetry.io/docs/concepts/signals/logs/) · [Logging architecture – kubernetes.io](https://kubernetes.io/docs/concepts/cluster-administration/logging/)

## Log shipping: Fluent Bit, Loki and LogQL

**What it is:** `kubectl logs` shows one pod at a time and loses everything when the pod is deleted. **Log shipping** collects logs from every container and sends them to a central store. **Fluent Bit** is the collector: it runs as a **DaemonSet** (one agent pod per node), reads the container log files under `/var/log/containers`, adds Kubernetes metadata and pushes the lines to Loki. **Loki** is the store: it indexes only the **labels** (`app=log-service`), not the full text, which makes it cheap, like "distributed grep". **LogQL** is its query language: a label selector `{app="log-service"}` followed by filters (`|= "attempt"` for text, `| json | method="GET"` for fields). **Grafana** is the UI.

**Why it matters:** Central logs outlive pods, merge all replicas into one view and can be searched by label. The design choice (index labels, scan text) is a cost trade-off: cheap to run, but queries need good labels.

**How you'll see it today:** [Step 6, section 1](./step-06-centralized-logging.md#1-the-problem-with-kubectl-logs) scales `log-service` to 3 and shows why `kubectl logs` is not enough. [Step 6, section 3](./step-06-centralized-logging.md#3-deploying-the-stack) installs the pinned charts with Helm ([Helm companion](../day-2/concepts.md#helm-charts-releases-and-values)). `{app="log-service"}` in **Explore** shows all replicas.

**Common pitfalls:**

* Expecting logs in Loki straight away with no traffic. Generate requests first ([step 6, task 5.1](./step-06-centralized-logging.md#task-51-generate-traffic)).
* Using the wrong chart repository: the Loki, Grafana and Tempo charts moved to `grafana-community`.
* Mounting only Docker paths. k3s uses containerd, so `/var/log` is enough.

**Go further:** [Loki labels – grafana.com](https://grafana.com/docs/loki/latest/get-started/labels/) · [LogQL log queries – grafana.com](https://grafana.com/docs/loki/latest/query/log_queries/)

## Metric types: counter, gauge, histogram

**What it is:** A **metric** is a number sampled over time. Prometheus has three types you will use. A **counter** only goes up (total requests, total errors); you read it as a rate. A **gauge** goes up and down (current memory, queue length). A **histogram** counts observations in buckets (how many requests took under 5 ms, 10 ms, 25 ms and so on), so percentiles such as p95 can be computed later, across all pods.

**Why it matters:** Choosing the right type decides what you can answer. A counter survives scrape gaps and lets you derive rates; an average latency hides the slow tail that users feel, which a histogram preserves.

**How you'll see it today:** [Step 7, section 3.1](./step-07-metrics-prometheus.md#31-the-metrics-code) defines `http_requests_total` (counter) and `http_request_duration_seconds` (histogram with explicit `buckets`) with `prom-client`. `curl localhost:8081/metrics | grep -E "^http_request"` shows the raw text.

**Common pitfalls:**

* Graphing a raw counter. It only grows; you want `rate(...)`.
* Bucket boundaries that do not match your latencies: percentiles are only as precise as the buckets.
* Using an average where a percentile is needed.

**Go further:** [Metric types – prometheus.io](https://prometheus.io/docs/concepts/metric_types/) · [Histograms and summaries – prometheus.io](https://prometheus.io/docs/practices/histograms/)

## RED and USE

**What it is:** Two checklists for deciding what to measure. **RED**, by Tom Wilkie, is for **request-driven services**: **R**ate (requests per second), **E**rrors (failed requests per second) and **D**uration (latency distribution). **USE**, by Brendan Gregg, is for **resources** such as CPU, memory, disks: **U**tilization (how busy), **S**aturation (how much work is waiting) and **E**rrors (error events, for example OOM kills). Google's **four golden signals** (latency, traffic, errors, saturation) cover similar ground.

**Why it matters:** Without a method, dashboards become random collections of graphs. The rule of thumb is: monitor your APIs with RED and your infrastructure (pods, nodes) with USE. Day 2's OOMKill and CPU throttling are USE-type problems.

**How you'll see it today:** [Step 7, section 1.1](./step-07-metrics-prometheus.md#11-the-red-method-by-tom-wilkie) explains both. [Step 7, section 6.2](./step-07-metrics-prometheus.md#62-create-a-red-dashboard) has you build a three-panel RED dashboard, one panel per letter. Day 2 background: [CPU throttling vs OOMKill](../day-2/concepts.md#cpu-throttling-vs-oomkill).

**Common pitfalls:**

* Applying RED to a resource or USE to an API. They answer different questions.
* Measuring only the average duration.

**Go further:** [Monitoring distributed systems (golden signals) – sre.google](https://sre.google/sre-book/monitoring-distributed-systems/) · [Instrumentation practices – prometheus.io](https://prometheus.io/docs/practices/instrumentation/)

## Label cardinality

**What it is:** Every distinct combination of label values is a separate **time series**. `route="/info"` and `route="/echo"` are two series; if you used the raw URL, `/users/1`, `/users/2` and so on would each create a new one. The number of distinct values is the **cardinality**, and it multiplies across labels.

**Why it matters:** Memory and storage in Prometheus grow with the number of series, not with the number of requests. An unbounded label (user ID, raw URL, request ID) causes a **cardinality explosion** that can bring the server down. That is why correlation IDs go in logs and traces, never in metric labels.

**How you'll see it today:** [Step 7, section 3.1](./step-07-metrics-prometheus.md#31-the-metrics-code) labels with `route: req.route?.path ?? "unmatched"`, the route **pattern**, not `req.url`. In `log-service` every request is caught by `app.all("*")`, so the route is always `*`.

**Common pitfalls:**

* Putting a user ID, URL or error message in a label.
* Forgetting that requests which match no route (including the chaos monkey's 500s from a middleware) become `unmatched`.

**Go further:** [Metric and label naming – prometheus.io](https://prometheus.io/docs/practices/naming/#labels)

## Prometheus: scraping and PromQL basics

**What it is:** Prometheus uses a **pull model**: your app exposes plain text at `/metrics`, and Prometheus **scrapes** it at an interval (5 s in the course). In Kubernetes it finds pods through discovery, here the `prometheus.io/scrape`, `port` and `path` annotations on the Pod template. The built-in `up` metric is `1` when the last scrape succeeded. **PromQL** queries the data:

* `rate(http_requests_total[1m])` is the per-second increase of a counter over the last minute.
* `sum(...) by (route)` aggregates series, keeping one label.
* `{status=~"5.."}` is a regex label filter (all 5xx).
* `histogram_quantile(0.95, sum by (le) (rate(http_request_duration_seconds_bucket[1m])))` rebuilds the 95th percentile from the buckets. The `le` ("less or equal") label is the bucket boundary and must be kept when you sum, or the calculation breaks.

**Why it matters:** Pull plus discovery means no manual target lists as pods come and go, and a failed scrape is itself a signal (`up == 0`). Percentiles computed from buckets can be aggregated across pods; precomputed percentiles cannot.

**How you'll see it today:** [Step 7, section 3.2](./step-07-metrics-prometheus.md#32-build--deploy) adds the annotations; [section 4.2](./step-07-metrics-prometheus.md#42-check-that-prometheus-scrapes-your-pod) checks `up{app="log-service"}`; [section 6.1](./step-07-metrics-prometheus.md#61-run-promql-queries) runs the Rate, Errors and Duration queries.

**Common pitfalls:**

* Annotating the Deployment instead of the **Pod template**: Prometheus sees pods, not Deployments.
* Dropping `le` in a `sum` and getting nonsense from `histogram_quantile`.
* A rate window shorter than a few scrape intervals gives no data.

**Go further:** [Querying basics – prometheus.io](https://prometheus.io/docs/prometheus/latest/querying/basics/) · [Query functions – prometheus.io](https://prometheus.io/docs/prometheus/latest/querying/functions/)

## Traces and spans

**What it is:** A **trace** is the whole journey of one request across services. A **span** is one unit of work inside it ("HTTP GET /info", "SQL query"), with a name, a start time, a duration and attributes. Spans nest: each has a parent, forming a tree. Seen on a timeline it is a **waterfall**:

```text
log-service: GET *                       |==============================| 1.2 s
  └─ GET (fetch to echo-service)         |   |=====================|        0.9 s
      └─ echo-service: GET /info         |      |=============|             0.6 s
                                         0                           1.2 s
```

*Illustrative numbers. The width of a bar is the duration, the indentation is the parent-child relationship.*

**Why it matters:** Logs say what happened and metrics say how often. Only a trace shows **where the time went** in one slow request, and which dependency was the culprit. You can see, for example, that the wait is inside `echo-service`, not in `log-service`.

**How you'll see it today:** [Step 8, task 5.3](./step-08-tracing-opentelemetry.md#task-53-reading-the-waterfall) opens a trace in Grafana's Tempo view; with `SIMULATE_DELAY_MS=2000` ([step 8, task 5.4](./step-08-tracing-opentelemetry.md#task-54-experiment)) the delay shows up in the `echo-service` span, and the `log-service` span is as long as the sum. Failed calls carry an error status you can search with **Status = error**.

**Common pitfalls:**

* Expecting spans from a service without instrumentation. The `echo-broken` image of [step 9](./step-09-debugging.md#task-4-bonus---use-observability-tools) has none, so a slow request through it is a gap in the waterfall.
* Reading a trace as exact. Clock skew between nodes shifts timestamps, and the example shape is illustrative.

**Go further:** [Traces – opentelemetry.io](https://opentelemetry.io/docs/concepts/signals/traces/)

## Context propagation and traceparent

**What it is:** For two services to contribute to one trace, the second must learn the trace ID and the caller's span ID. **Context propagation** passes them in a request header. The standard is **W3C Trace Context**, whose header is `traceparent`, with the format `<version>-<trace-id>-<parent-span-id>-<trace-flags>`, for example `00-8320e84729a43429e7ab369a72ad0d79-129a46b88fd4fdf0-01`. The caller **injects** the header into its outgoing request; the receiver **extracts** it and creates its span with the same trace ID and the received span ID as parent.

**Why it matters:** It is the standardised, automatic version of the `X-Request-ID` you wrote by hand in step 3. Because it is a standard, proxies, libraries and backends from different vendors all understand it, and it carries the parent-child link, which gives you timing and structure, not only grouping.

**How you'll see it today:** [Step 8, section 6](./step-08-tracing-opentelemetry.md#6-how-context-propagation-works-under-the-hood) explains inject and extract. `kubectl logs deploy/log-service --tail=5` and `kubectl logs deploy/echo-service --tail=5` show the **same `trace_id`** for one request.

**Common pitfalls:**

* A hop that does not forward the header (a service without instrumentation, or a proxy that drops it) splits the trace in two.
* Mixing the old `X-Request-ID` convention and `traceparent` in the same system without deciding which is the source of truth.

**Go further:** [Context propagation – opentelemetry.io](https://opentelemetry.io/docs/concepts/context-propagation/) · [Trace Context – w3.org](https://www.w3.org/TR/trace-context/#traceparent-header)

## OpenTelemetry: API, SDK and zero-code instrumentation

**What it is:** **OpenTelemetry (OTel)** is a vendor-neutral standard and set of libraries for producing traces, metrics and logs. Its pieces are deliberately separate. The **API** (`@opentelemetry/api`) is a small stable interface that code uses to read or create spans; without an SDK behind it, it does nothing. The **SDK** does the real work: sampling, processing, exporting. **Instrumentation** is the code that creates spans for libraries (HTTP, `fetch`, Express). **Zero-code (automatic) instrumentation** installs the SDK and the instrumentations for you, without changes to your application code. In Node.js you start it with `node --import @opentelemetry/auto-instrumentations-node/register server.js`.

**Why it matters:** You instrument once, in a standard way, and can change backend (Tempo, Jaeger, a vendor) by configuration. Zero-code gives you spans for incoming requests, outgoing `fetch` calls and Express routes with no edits to business logic. Our only code change is one line that reads the active span's ID for the logs, through the API.

**How you'll see it today:** [Step 8, section 3](./step-08-tracing-opentelemetry.md#3-zero-code-instrumentation) shows the Dockerfile `CMD` with `--import`, and the line `trace_id: trace.getActiveSpan()?.spanContext().traceId`. Outside a request, or with OTel disabled, `getActiveSpan()` returns `undefined` and the field is left out.

**Common pitfalls:**

* **ES modules need an extra hook.** Our services use `import express from "express"`. Without `NODE_OPTIONS="--experimental-loader=@opentelemetry/instrumentation/hook.mjs"` you still get HTTP and `fetch` spans, but not Express route spans. It prints an `ExperimentalWarning`, which is expected; upstream OpenTelemetry documents this hook for ESM.
* A `MetadataLookupWarning` at startup is harmless: resource detectors look for a cloud metadata server that does not exist on a laptop.
* Rebuilding an image with the same tag and not restarting the Deployment ([Day 1 background](../day-1/concepts.md#getting-local-images-into-the-cluster)).

**Go further:** [Zero-code instrumentation for JavaScript – opentelemetry.io](https://opentelemetry.io/docs/zero-code/js/) · [ES modules support – opentelemetry-js on GitHub](https://github.com/open-telemetry/opentelemetry-js/blob/main/doc/esm-support.md)

## OTEL environment variables, OTLP, Tempo and the collector

**What it is:** OpenTelemetry SDKs are configured by **environment variables** (`OTEL_*`) defined in the specification, so they work the same across languages and SDK versions: `OTEL_SERVICE_NAME` (the name shown in Tempo), `OTEL_EXPORTER_OTLP_ENDPOINT` (where to send), `OTEL_EXPORTER_OTLP_PROTOCOL` (`grpc` or `http/protobuf`), and `OTEL_TRACES_EXPORTER`, `OTEL_METRICS_EXPORTER`, `OTEL_LOGS_EXPORTER` (`otlp` or `none`). **OTLP** is the OpenTelemetry wire protocol; its default ports are **4317** for gRPC and **4318** for HTTP. **Tempo** is Grafana's trace backend, and here it receives OTLP directly. A **collector** is a separate service that sits between applications and backends to receive, process (batch, filter, add attributes) and fan out telemetry. The course does **not** deploy one: services send straight to Tempo. In production you would usually put a collector in between.

**Why it matters:** Configuration in the manifest, not in code, means you change the destination or turn signals on and off without rebuilding the image. A collector decouples applications from backends and centralises sampling, retries and credentials.

**How you'll see it today:** [Step 8, section 4](./step-08-tracing-opentelemetry.md#4-deploying-the-otel-services) lists the variables in a table. Metrics and logs are `none` because they already go to Prometheus and Loki. [Section 2 of step 8](./step-08-tracing-opentelemetry.md#2-deploying-tempo-the-store) configures Tempo's OTLP receivers on `0.0.0.0:4317` and `:4318`, and Tempo's search API (`/api/search/tag/service.name/values`) confirms both services reported.

**Common pitfalls:**

* Protocol and port mismatch: `4317` speaks gRPC, `4318` speaks HTTP.
* Empty Tempo search right after traffic: wait about 15 seconds, then check `OTEL_EXPORTER_OTLP_ENDPOINT`.
* Day 4 has no Tempo: its manifests set `OTEL_TRACES_EXPORTER=none` so the exporter does not log connection errors.

**Go further:** [SDK configuration – opentelemetry.io](https://opentelemetry.io/docs/languages/sdk-configuration/general/) · [OTLP specification – opentelemetry.io](https://opentelemetry.io/docs/specs/otlp/) · [Collector – opentelemetry.io](https://opentelemetry.io/docs/collector/)

## Correlating logs and traces

**What it is:** Correlation means jumping from one pillar to another using a shared identifier. Our JSON logs carry a `trace_id` field (taken from the active span). Grafana is configured with two links, provisioned in `grafana-values.yaml`. On the **Loki** data source, a **derived field** extracts `trace_id` from each log line with a regex and turns it into a link to the data source with UID `tempo`. On the **Tempo** data source, `tracesToLogsV2` adds a "Logs for this span" button that queries Loki for lines containing the trace ID. Both rely on **provisioning** (data sources created from config, with fixed `uid` values `loki`, `prometheus`, `tempo`), so that links refer to them by UID.

**Why it matters:** This is the payoff of the three pillars: an error in the logs leads to the full request path, and the request path leads back to every log line of that request in all services. During an incident it saves the step of copy-pasting IDs between tools.

**How you'll see it today:** [Step 8, section 8](./step-08-tracing-opentelemetry.md#8-the-correlation-demo-logs-to-traces-and-back) runs the round trip: Explore, Loki, `{app="log-service"} |= "trace_id"`, click the Tempo link, then use "Logs for this span". [Step 6, section 4](./step-06-centralized-logging.md#4-accessing-grafana) shows the provisioned data sources.

**Common pitfalls:**

* Logs without the field (an uninstrumented service) have no link.
* In provisioning files `$` starts an environment variable; Grafana's own variables must be written `$$`, as in `$${__value.raw}`.
* Changing a data source UID breaks every link and dashboard that refers to it.

**Go further:** [Configure the Tempo data source – grafana.com](https://grafana.com/docs/grafana/latest/datasources/tempo/configure-tempo-data-source/) · [Loki data source – grafana.com](https://grafana.com/docs/grafana/latest/datasources/loki/)

## A debugging methodology

**What it is:** A systematic way to find the layer that is broken, from the outside in. Failures can be in the **code**, the **container**, the **Pod**, the **network**, the **configuration** or the **resources**. The workflow of step 9: (1) `kubectl get pods`, read the state and the `RESTARTS` column; (2) `kubectl logs` (and `-p` for the previous crash); (3) `kubectl describe pod`, reading the Events at the bottom; (4) check the Service has endpoints (`kubectl get endpointslices -l kubernetes.io/service-name=<svc>`) and bypass it with `port-forward`; (5) `kubectl exec` into the container; (6) an ephemeral container with `kubectl debug` if there is no shell; (7) the observability stack (metrics, logs, traces). Fixing one problem often reveals the next, so separate **root cause** from **symptom**.

**Why it matters:** Guessing wastes time. A fixed order narrows the search: if the Pod does not start, nothing downstream matters; if the Service has no endpoints, the problem is the selector, not the app. It also shows what you would have wished you had instrumented.

**How you'll see it today:** [Step 9](./step-09-debugging.md#the-debugging-workflow) lists the commands. The `k8s/day-3/broken-app.yaml` challenge hides three problems in three layers: a missing ConfigMap (`CreateContainerConfigError`), a liveness probe on the wrong port, and a Service selector typo. Day 1 and 2 background: [labels and selectors](../day-1/concepts.md#labels-and-selectors), [probes](../day-2/concepts.md#liveness-readiness-and-startup-probes), [cluster DNS](../day-1/concepts.md#cluster-dns-and-service-discovery).

**Common pitfalls:**

* Starting at the app code when the Pod never started.
* Fixing the probe port and stopping, while the Service still has no endpoints (bug 3 hides behind bug 1).
* Using `curl` in a debug shell on an Alpine image: it has `wget`, not `curl` ([step 9, section 5](./step-09-debugging.md#5-go-inside-the-container-interactive-debugging)).

**Go further:** [Debug running Pods – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/) · [Debug Services – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/)

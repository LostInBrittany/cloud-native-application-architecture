# Day 3 – Cloud Native Patterns & Observability

## Objectives

At the end of this day, you should be able to:

*   **Expose services with Ingress and the Gateway API** (Layer 7 routing).
*   Understand and implement **application-level resilience patterns** (timeouts, retries).
*   Trace a request across multiple services using **distributed tracing**: first by hand with a correlation ID, then with **OpenTelemetry and Tempo**.
*   Explain the "Three Pillars of Observability": **Logs, Metrics, and Traces**.
*   Ship structured logs to a centralized system.
*   Expose application metrics (a counter and a latency histogram) and visualize them in **Prometheus & Grafana** with the RED method.
*   **Debug** a broken distributed application using a systematic approach.

Day 3 helps you move from "It runs on my machine" to "It runs in production and I know what it's doing".

> New to these ideas? Read [concepts.md](./concepts.md) first.

### Concepts you'll meet today

Each one is explained in [concepts.md](./concepts.md):

* [Ingress and Ingress controllers](./concepts.md#ingress-and-ingress-controllers), [Gateway API: GatewayClass, Gateway and HTTPRoute](./concepts.md#gateway-api-gatewayclass-gateway-and-httproute), [path rewriting with URLRewrite](./concepts.md#path-rewriting-with-urlrewrite), [ingress-nginx retirement and Traefik on k3s](./concepts.md#ingress-nginx-retirement-and-traefik-on-k3s)
* [Cascading failure and graceful degradation](./concepts.md#cascading-failure-and-graceful-degradation), [timeouts and overall deadlines](./concepts.md#timeouts-and-overall-deadlines)
* [Retries, exponential backoff and jitter](./concepts.md#retries-exponential-backoff-and-jitter), [idempotency](./concepts.md#idempotency), [retry amplification](./concepts.md#retry-amplification), [circuit breakers (concept only)](./concepts.md#circuit-breakers-concept-only)
* [Correlation IDs](./concepts.md#correlation-ids), [monitoring, observability and the three pillars](./concepts.md#monitoring-observability-and-the-three-pillars)
* [Structured logging](./concepts.md#structured-logging), [log shipping: Fluent Bit, Loki and LogQL](./concepts.md#log-shipping-fluent-bit-loki-and-logql)
* [Metric types: counter, gauge, histogram](./concepts.md#metric-types-counter-gauge-histogram), [RED and USE](./concepts.md#red-and-use), [label cardinality](./concepts.md#label-cardinality), [Prometheus: scraping and PromQL basics](./concepts.md#prometheus-scraping-and-promql-basics)
* [Traces and spans](./concepts.md#traces-and-spans), [context propagation and traceparent](./concepts.md#context-propagation-and-traceparent), [OpenTelemetry: API, SDK and zero-code instrumentation](./concepts.md#opentelemetry-api-sdk-and-zero-code-instrumentation), [OTEL environment variables, OTLP, Tempo and the collector](./concepts.md#otel-environment-variables-otlp-tempo-and-the-collector), [correlating logs and traces](./concepts.md#correlating-logs-and-traces)
* [A debugging methodology](./concepts.md#a-debugging-methodology)

**New cluster today:** Step 1 ([§1.2](./step-01-ingress-basics.md#12-cluster-setup)) deletes the Day 2 cluster and creates a fresh `day3` cluster, so start there.

## Context

In Day 1 and 2, we focused on *deployment* and *platform primitives*.
But deploying is only Day 1 stuff.
Real engineering happens when things break, and in distributed systems, they **always** break.

Today we focus on two critical questions:

1.  **Resilience**: How do I keep serving users when a dependency fails?
2.  **Observability**: How do I know *why* it failed?

---

## Morning – Resilience & Patterns

We will purposefully introduce failures and network issues to see how our applications behave.

### Step 1 – Ingress and Gateway API (Traefik)
👉 [Go to Step 1: Ingress and Gateway API](./step-01-ingress-basics.md)

### Step 2 – Graceful Degradation & Timeouts
👉 [Go to Step 2: Graceful Degradation](./step-02-graceful-degradation.md)

### Step 3 – Distributed Tracing (The Manual Way)
👉 [Go to Step 3: Distributed Tracing](./step-03-distributed-tracing.md)

### Step 4 – Retry Strategies & Backoff
👉 [Go to Step 4: Retry Strategies](./step-04-retry-strategies.md)

---

## Afternoon – The Complete Observability Stack

We stop guessing and start measuring using **Loki, Prometheus, Tempo and Grafana**.

### Step 5 – The Three Pillars of Observability
👉 [Go to Step 5: The Three Pillars](./step-05-three-pillars.md)

### Step 6 – Logs (Fluent Bit + Loki)
👉 [Go to Step 6: Centralized Logging](./step-06-centralized-logging.md)

### Step 7 – Metrics (Prometheus & Grafana)
👉 [Go to Step 7: Metrics & Prometheus](./step-07-metrics-prometheus.md)

### Step 8 – Traces (OpenTelemetry + Tempo)
👉 [Go to Step 8: OpenTelemetry & Tempo](./step-08-tracing-opentelemetry.md)

### Step 9 – Debugging Challenge
👉 [Go to Step 9: "Break me" Challenge](./step-09-debugging.md)

---

## Conclusion & Summary

👉 [Go to Day 3 Summary](./step-10-summary.md)

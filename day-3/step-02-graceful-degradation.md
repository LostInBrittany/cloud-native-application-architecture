# Step 2 – Graceful Degradation & Timeouts

> Background: [cascading failure and graceful degradation](./concepts.md#cascading-failure-and-graceful-degradation), [timeouts and overall deadlines](./concepts.md#timeouts-and-overall-deadlines).

## The Fallacy of the Happy Path

In a monolith, a function call is fast and reliable.
In a distributed system, a network call to another service is **slow and unreliable**.

If `Service A` calls `Service B` and `Service B` hangs:
1.  `Service A` waits...
2.  `Service A`'s threads/resources fill up.
3.  `Service A` crashes or becomes unresponsive.
4.  **Cascading Failure**: The entire platform goes down because of one slow service.

## Goal

We will make our `log-service` (the consumer) survive a slow dependency, and see exactly what a user experiences before and after.

> **Where we are.** In step 1 you applied `k8s/day-3/backends.yaml`: an `echo-service` (no artificial delay yet) and a `log-service` that calls it. The `HTTPRoute` sends `/echo` and `/log` to them. In this step we **apply new manifests on top of those Deployments**: `kubectl apply` updates them in place (same names, new image or settings), so there is nothing to delete first.

## 1. Simulate Latency

To test timeouts, we need a slow service. Instead of finding a real slow server, we make our `echo-service` artificially slow.

### 1.1 The Code

The image `echo-service-with-delay` (source in `services/day-3/echo-service-with-delay`) is the Day 1 `echo-service` plus one middleware, placed **before** the routes:

```javascript
// SIMULATE LATENCY
const SIMULATE_DELAY_MS = Number(process.env.SIMULATE_DELAY_MS ?? 0);

app.use((req, res, next) => {
    if (SIMULATE_DELAY_MS > 0) {
        // console.log(`Simulating delay of ${SIMULATE_DELAY_MS}ms...`);
        setTimeout(next, SIMULATE_DELAY_MS);
    } else {
        next();
    }
});
```

With `SIMULATE_DELAY_MS=0` (the default) requests pass straight through. Any other value delays **every** request by that many milliseconds. The image was built by `scripts/build-all.sh` and imported into the cluster by `scripts/import-day.sh 3 day3`.

### 1.2 The Manifest

`k8s/day-3/echo-service-with-delay.yaml` is the same Deployment and Service as in step 1, with one important change: `SIMULATE_DELAY_MS` is now `3000`.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: echo-service
  labels:
    app: echo-service
spec:
  replicas: 1
  selector:
    matchLabels:
      app: echo-service
  template:
    metadata:
      labels:
        app: echo-service
    spec:
      containers:
        - name: echo-service
          # Make sure to build this image from services/day-3/echo-service-with-delay
          image: echo-service-with-delay:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_NAME
              value: "echo-service"
            - name: APP_VERSION
              value: "echo-service-with-delay"
            - name: FEATURE_FLAG_X
              value: "off"
            - name: SIMULATE_DELAY_MS
              value: "3000" # 3 seconds delay
---
apiVersion: v1
kind: Service
metadata:
  name: echo-service
  labels:
    app: echo-service
spec:
  type: ClusterIP
  selector:
    app: echo-service
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

Apply it. Kubernetes sees a changed pod template and rolls the `echo-service` pod:

```bash
kubectl apply -f k8s/day-3/echo-service-with-delay.yaml
kubectl rollout status deployment/echo-service
```

> Right after a rollout, the old pod may still be shutting down for a few seconds. If your first `curl` returns `Bad Gateway` or `fetch failed`, wait a few seconds and send it again. The same applies after every `kubectl apply` of a new image in the next steps.

### 1.3 Verify the Latency

The `HTTPRoute` from step 1 rewrites the prefix `/echo` to `/`, so `/echo/info` reaches the service as `/info`:

```bash
time curl localhost:8080/echo/info
```

You should see the JSON answer after about **3 seconds**.

## 2. Cascading Latency

We are going to see a real-world scenario: **Cascading Latency**.

You have two services:
1.  **`log-service`** (Consumer): the service our users call.
2.  **`echo-service`** (Dependency): a downstream service that is now **slow** (3 s per request).

### 2.1 The "Enrichment" Feature

`log-service` "enriches" every request with data from `echo-service`. The code is in `services/day-3/log-service-with-service-dependencies/server.js`:

```javascript
// Mock dependency URL (in K8s this would be the service DNS)
const DEPENDENCY_URL = process.env.DEPENDENCY_URL || "http://echo-service:8080/info";

app.all("*", async (req, res) => {
    let dependencyInfo = null;

    try {
        console.log(`Calling dependency: ${DEPENDENCY_URL}`);
        const response = await fetch(DEPENDENCY_URL);
        if (response.ok) {
            dependencyInfo = await response.json();
        } else {
            dependencyInfo = { error: `Dependency returned ${response.status}` };
        }
    } catch (error) {
        console.error("Dependency call failed:", error.message);
        dependencyInfo = { error: error.message };
    }

    res.json({
        message: "Hello from log-service",
        received: {
            method: req.method,
            path: req.path,
            query: req.query,
            body: req.body,
            headers: req.headers
        },
        enrichment: dependencyInfo, // The data from the slow service
        environment: {
            hostname: os.hostname(),
            version: APP_VERSION,
            logLevel: LOG_LEVEL
        }
    });
});
```

Things to notice:
*   `app.all("*", ...)` answers **any** method and path, so `GET /log`, `POST /log` or `GET /anything` all work (Express 4 syntax).
*   The dependency URL comes from the environment variable `DEPENDENCY_URL`. In Kubernetes it is the Service DNS name `http://echo-service:8080/info`: a pod-to-pod call **inside the cluster**, which never goes through the Gateway. The Gateway (`localhost:8080/echo`) is only for clients outside the cluster.
*   `fetch(DEPENDENCY_URL)` has **no timeout**. If `echo-service` takes 3 s, `log-service` takes 3 s too.

This is the `log-service` you deployed in step 1 (`k8s/day-3/backends.yaml`). Nothing to apply.

### 2.2 Verify the Cascading Latency

```bash
time curl localhost:8080/log
```

Expected time: **3+ seconds**. The user of `log-service` pays for the slowness of a dependency they have never heard of. With enough traffic, all of `log-service`'s resources end up waiting for `echo-service`.

## 3. The Timeout Pattern

We cannot let a helper service bring down our main service.

**Goal:** `log-service` gives up if `echo-service` takes more than **1 second**, and still answers the user.

### 3.1 The Code

The fixed version is `services/day-3/log-service-with-timeout/server.js`. The only change is in the request handler:

```javascript
    let dependencyInfo = null;

    try {
        console.log(`Calling dependency: ${DEPENDENCY_URL}`);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1000); // 1s timeout

        try {
            const response = await fetch(DEPENDENCY_URL, { signal: controller.signal });
            if (response.ok) {
                dependencyInfo = await response.json();
            } else {
                dependencyInfo = { error: `Dependency returned ${response.status}` };
            }
        } finally {
            clearTimeout(timeoutId);
        }
    } catch (error) {
        if (error.name === 'AbortError') {
            console.warn("Dependency call timed out");
            dependencyInfo = { error: "upstream_dependency_timeout", degraded: true };
        } else {
            console.error("Dependency call failed:", error.message);
            dependencyInfo = { error: error.message };
        }
    }
```

Modern JavaScript's `fetch()` is cancelled with an `AbortSignal`:

1.  Create an `AbortController` – it gives you control to cancel the request.
2.  Pass its `signal` to `fetch`.
3.  Start a timer that calls `controller.abort()` after the time limit.
4.  Catch the `AbortError` and degrade gracefully.
5.  **Always clear the timer** (the `finally` block) so a finished request does not leave a timer behind.

> In step 4 we use the shorter `AbortSignal.timeout(ms)`, which creates the signal *and* the timer in one call. Here we keep the explicit form to see every moving part.

**Graceful degradation** is the point: when the dependency times out, we do not return a 500. We answer `200 OK` and flag the missing part (`"degraded": true`). The user gets a slightly poorer answer, not an error.

### 3.2 The Manifest

`k8s/day-3/log-service-with-timeout.yaml` is the same Deployment as before with the new image:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: log-service
  labels:
    app: log-service
spec:
  replicas: 1
  selector:
    matchLabels:
      app: log-service
  template:
    metadata:
      labels:
        app: log-service
    spec:
      containers:
        - name: log-service
          # This image should be built from services/day-3/log-service-with-timeout
          image: log-service-with-timeout:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_VERSION
              value: "log-service-with-timeout"
            - name: LOG_LEVEL
              value: "info"
            - name: DEPENDENCY_URL
              value: "http://echo-service:8080/info"
---
apiVersion: v1
kind: Service
metadata:
  name: log-service
  labels:
    app: log-service
spec:
  type: ClusterIP
  selector:
    app: log-service
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

```bash
kubectl apply -f k8s/day-3/log-service-with-timeout.yaml
kubectl rollout status deployment/log-service
```

> **If you change `server.js` yourself**: rebuild, import the image, and restart the Deployment. The tag stays `:latest` and `imagePullPolicy` is `IfNotPresent`, so the node keeps using the image it already has until the pod is recreated.
>
> ```bash
> docker build -t log-service-with-timeout:latest services/day-3/log-service-with-timeout
> k3d image import log-service-with-timeout:latest -c day3
> kubectl rollout restart deployment/log-service
> ```

### 3.3 Verify

Send the same request as before:

```bash
time curl localhost:8080/log
```

**Expected result**:
*   Response time: **about 1 second** (the timeout threshold), not 3.
*   Status: **200 OK**.
*   Content: the `enrichment` field is `{"error":"upstream_dependency_timeout","degraded":true}`.
*   `kubectl logs -l app=log-service --tail=5` shows `Dependency call timed out`.

> You have successfully turned a critical failure (3 s latency for everybody) into a minor degradation (one missing field).

---

[Next: Distributed Tracing](./step-03-distributed-tracing.md)

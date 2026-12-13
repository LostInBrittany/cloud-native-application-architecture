# Step 3 – Distributed Tracing (The Manual Way)

> Background: [correlation IDs](./concepts.md#correlation-ids), [structured logging](./concepts.md#structured-logging).

## "Where did my request die?"

In a microservices architecture, a single user action might trigger calls to 5 different services.
If an error occurs, checking the logs of 5 services manually is impossible at scale unless you can correlate them.

## The Solution: Correlation IDs (Trace IDs)

We need to pass a unique ID along the chain:

```text
[Client] -> [Service A] (TraceID=abc) -> [Service B] (TraceID=abc)
```

We will implement this **manually** to understand the mechanism before using tools like OpenTelemetry.

The two services already exist in the repo: `services/day-3/log-service-with-tracing` (it started as a copy of `log-service-with-timeout`) and `services/day-3/echo-service-with-tracing` (a copy of `echo-service-with-delay`). Below is what changed in each.

## 1. `log-service` (The Initiator)

`log-service` must:
1.  Use the `X-Request-ID` header if the caller already sent one (a client, a proxy, another service).
2.  If not, generate a new UUID. Node.js has one built in: `crypto.randomUUID()`, no npm package needed.
3.  **Log it** in every log line.
4.  **Propagate it** to `echo-service`.

The ID is read once, in a middleware, and stored on the request object so every later handler can use it:

```javascript
app.use((req, res, next) => {
    // 1. Get or Generate Trace ID
    const traceId = req.headers['x-request-id'] || crypto.randomUUID();

    // Attach traceId to request object for use in route handlers
    req.traceId = traceId;

    const context = {
        timestamp: new Date().toISOString(),
        msg: "Handling request",
        traceId: traceId,
        method: req.method,
        path: req.path,
        hostname: os.hostname(),
        version: APP_VERSION,
        // headers: req.headers, // Optional: reduce noise
    };

    // Log to stdout (standard way in K8s)
    console.log(JSON.stringify(context));

    next();
});
```

Then the handler passes it on to the dependency:

```javascript
app.all("*", async (req, res) => {
    let dependencyInfo = null;

    try {
        console.log(`Calling dependency: ${DEPENDENCY_URL}`);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1000); // 1s timeout

        try {
            const response = await fetch(DEPENDENCY_URL, {
                signal: controller.signal,
                headers: {
                    'X-Request-ID': req.traceId // <--- Use ID from middleware
                }
            });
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
    // ... then res.json(...) as before
});
```

The line `'X-Request-ID': req.traceId` is the critical one: **passing the baton**. If you forget it in one service, the chain is broken and you cannot follow the request any further.

## 2. `echo-service` (The Receiver)

`echo-service` must read `X-Request-ID` and log it:

```javascript
app.use((req, _res, next) => {
    const traceId = req.headers['x-request-id'] || "unknown";

    console.log(
        JSON.stringify({
            timestamp: new Date().toISOString(),
            msg: "Handling request",
            traceId: traceId, // <--- Correlation happens here
            method: req.method,
            path: req.path,
            hostname: os.hostname(),
        })
    );
    next();
});
```

If nobody sent an ID (for example a direct `curl` to echo-service), it logs `"unknown"`.

## 3. Deploy

The images were built by `scripts/build-all.sh`. Import them into the cluster (again if you rebuilt anything) and apply the two manifests. Both update the existing Deployments in place:

```bash
scripts/import-day.sh 3 day3

kubectl apply -f k8s/day-3/echo-service-with-tracing.yaml
kubectl apply -f k8s/day-3/log-service-with-tracing.yaml

kubectl rollout status deployment/echo-service
kubectl rollout status deployment/log-service
```

`echo-service-with-tracing.yaml` sets `SIMULATE_DELAY_MS` to `0` again, so the logs stay easy to read.

> The tags are `:latest` with `imagePullPolicy: IfNotPresent`. If you rebuild an image and import it again, also run `kubectl rollout restart deployment/<name>`, otherwise the pod keeps running the old image.

## 4. Verify

1.  Send a request with an ID of your own, so you can recognise it:
    ```bash
    curl -H "X-Request-ID: demo-123" localhost:8080/log
    ```
2.  **Find the trace** in the logs of both services:

    ```bash
    kubectl logs -l app=log-service --tail=10
    kubectl logs -l app=echo-service --tail=10
    ```

    You should see `"traceId":"demo-123"` in **both** outputs.
3.  Now send a request without an ID: `log-service` generates a UUID, and the same UUID shows up in both logs.
    ```bash
    curl localhost:8080/log
    ```

> **Why this matters:**
> If `echo-service` throws an error, you can grep for that TraceID and instantly find the log entry in `log-service` that triggered it.

> **The limits of doing it by hand.** Every service must remember to read and forward the header; `X-Request-ID` is our own convention, so no tool understands it; and it tells you *which* logs belong together but not *how long* each hop took. Step 8 replaces it with the standard `traceparent` header and OpenTelemetry.

---

[Next: Retry Strategies](./step-04-retry-strategies.md)

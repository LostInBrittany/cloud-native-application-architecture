# Step 4 – Retry Strategies & Backoff

> Background: [retries, backoff and jitter](./concepts.md#retries-exponential-backoff-and-jitter), [idempotency](./concepts.md#idempotency), [retry amplification](./concepts.md#retry-amplification), [circuit breakers](./concepts.md#circuit-breakers-concept-only), [timeouts and deadlines](./concepts.md#timeouts-and-overall-deadlines).

## "Network glitches happen"

Sometimes a request fails simply due to a temporary packet loss, a GC pause, or a route update.
If we fail immediately, the user sees an error for a transient issue.

## Goal

Implement robust retry logic using **Exponential Backoff and Jitter**, with timeouts that stay under control.

## 1. The Theory

### 1.1 Naive Retry (The Storm)

If `Service A` retries immediately 3 times:
1.  `Service B` is overloaded.
2.  `Service A` sends 3x more traffic instantly.
3.  `Service B` is **definitely** dead now.

**Rule**: Never retry without a delay.

### 1.2 Exponential Backoff

Wait longer between each attempt:
1.  Fail -> Wait 100ms
2.  Fail -> Wait 200ms
3.  Fail -> Wait 400ms
4.  Give up.

### 1.3 Jitter (Randomness)

If 100 instances of `Service A` fail at the same time (e.g., due to a brief network blip), and they all retry in exactly 100ms, they will D-DoS `Service B` in synchronized waves (**Thundering Herd** problem).

**Solution**: Add randomness (Jitter).
Wait `BackoffTime + Random(0, 50ms)`.

### 1.4 Two Timeouts, Not One

A retry loop needs **two** time limits:

*   A **per-attempt timeout**: how long one try may take (here 1 s). Each attempt gets its **own** fresh `AbortSignal.timeout(...)`. An abort signal that has fired is fired forever, so a single shared signal would make every later attempt fail instantly.
*   An **overall deadline**: how long the whole call may take, backoff sleeps included (here 3 s). When the budget is spent we stop, and that failure is **not** retried: the caller is waiting.

> **Theory box: retries are only safe for idempotent calls**
>
> A call is *idempotent* if doing it twice has the same effect as doing it once. `GET` is. `POST /payments` is not: if the first attempt reached the server but the answer got lost, a retry charges the customer twice. Retry only idempotent operations, or make the others idempotent with an *idempotency key* that the server uses to recognise duplicates.
>
> **Retry amplification.** Retries multiply across layers. If A calls B and B calls C, and each layer makes 4 attempts (1 + 3 retries), one user request can become 4 x 4 = 16 calls to C, and 64 with one more layer. A struggling service is hit hardest exactly when it can least afford it. That is why we retry in **one** layer only, keep the number of retries small, and always bound the total time.

> **What a circuit breaker would add**
>
> *   After enough consecutive failures the breaker **opens**: calls fail immediately, without even trying the dependency.
> *   This gives the dependency room to recover, instead of being hit by every retry of every client.
> *   After a pause it lets one trial request through (**half-open**): if it works the breaker closes, otherwise it stays open. We do not implement it today; service meshes and client libraries provide it.

## 2. Prepare: The "Flaky" Service

We need a service that fails randomly to test our retries.

`services/day-3/echo-service-flaky` is the echo service (with the JSON logging and trace ID of step 3) plus a "chaos monkey" middleware. It sits right after `const app = express()` and the request-logging middleware, before the routes:

```javascript
// CHAOS MONKEY
const FLAKY_RATE = Number(process.env.FLAKY_RATE ?? 0.5); // probability of failure (0 to 1)

app.use((req, res, next) => {
    // Never fail the health probes: a flaky app is not a dead app
    if (req.path === "/healthz" || req.path === "/readyz") return next();

    if (Math.random() < FLAKY_RATE) {
        console.log(
            JSON.stringify({
                timestamp: new Date().toISOString(),
                msg: "💥 Simulating chaos failure (500)",
                traceId: req.headers['x-request-id'] || "unknown", // Keep trace context!
                method: req.method,
                path: req.path,
                hostname: os.hostname(),
            })
        );
        return res.status(500).json({ error: "Internal Server Error (Simulated)" });
    }
    next();
});
```

*   The failure probability comes from the environment variable `FLAKY_RATE` (a number between 0 and 1, default `0.5`).
*   Health probes (`/healthz`, `/readyz`) are never failed: a flaky app is not a dead app, and Kubernetes should not restart it because of the chaos.

Its manifest, `k8s/day-3/echo-service-flaky.yaml`, sets `FLAKY_RATE` explicitly:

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
          # This image should be built from services/day-3/echo-service-flaky
          image: echo-service-flaky:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_NAME
              value: "echo-service-flaky"
            - name: APP_VERSION
              value: "chaos-mode"
            - name: FLAKY_RATE
              value: "0.5" # probability that a request fails (0 to 1)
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

## 3. Implement Retries in the Consumer

`services/day-3/log-service-with-retries` is `log-service-with-tracing` with a retry loop. We use a simple loop for clarity.

### 3.1 Exponential Backoff + Jitter + Two Timeouts

```javascript
// Retry policy
const MAX_RETRIES = 3;            // 1 first attempt + 3 retries
const PER_ATTEMPT_TIMEOUT_MS = Number(process.env.PER_ATTEMPT_TIMEOUT_MS ?? 1000);
const OVERALL_DEADLINE_MS = Number(process.env.OVERALL_DEADLINE_MS ?? 3000);

// Thrown when the overall budget is spent. It is never retried.
class DeadlineExceededError extends Error {
    constructor() {
        super(`Overall deadline of ${OVERALL_DEADLINE_MS}ms exceeded`);
        this.name = "DeadlineExceededError";
    }
}

// Helper: Wait function
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Helper: Fetch with Retry.
// - one fresh AbortSignal.timeout() per attempt (a signal that has fired cannot be reused)
// - one overall deadline for the whole call, retries and backoff included
async function fetchWithRetry(url, options = {}) {
    const deadline = Date.now() + OVERALL_DEADLINE_MS;
    let lastError;

    for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new DeadlineExceededError();

        try {
            const response = await fetch(url, {
                ...options,
                signal: AbortSignal.timeout(Math.min(PER_ATTEMPT_TIMEOUT_MS, remaining)),
            });

            if (response.ok) {
                console.log(`Dependency call succeeded on attempt #${attempt}`);
                return response;
            }

            // Client errors (4xx): retrying will not help, give the answer back
            if (response.status >= 400 && response.status < 500) return response;

            await response.body?.cancel(); // free the connection before retrying
            lastError = new Error(`Server returned ${response.status}`);
        } catch (error) {
            lastError = error; // per-attempt timeout, connection error...
        }

        if (attempt > MAX_RETRIES) break; // no retries left

        // Exponential backoff (100, 200, 400 ms) + jitter (0-50 ms) against thundering herds
        const delay = 100 * 2 ** (attempt - 1) + Math.floor(Math.random() * 50);
        if (Date.now() + delay >= deadline) throw new DeadlineExceededError();

        console.warn(`Attempt #${attempt} failed: ${lastError.message}. Retrying in ${delay}ms...`);
        await sleep(delay);
    }
    throw lastError;
}
```

Read it from the top:
*   `fetchWithRetry` computes **one** deadline for the whole call.
*   Every attempt calls `fetch` with a new `AbortSignal.timeout(...)`, never longer than the time left before the deadline.
*   A 5xx answer or a network error / timeout is retried. A 4xx answer is returned immediately: retrying a bad request cannot fix it.
*   Between attempts it sleeps `100 * 2^(attempt-1)` ms plus 0-50 ms of jitter. If that sleep would overrun the deadline it gives up at once with `DeadlineExceededError`.

### 3.2 The Handler

The handler just calls `fetchWithRetry` and turns each kind of failure into a degraded answer (never a 500):

```javascript
app.all("*", async (req, res) => {
    let dependencyInfo = null;

    try {
        console.log(`Calling dependency: ${DEPENDENCY_URL}`);

        const response = await fetchWithRetry(DEPENDENCY_URL, {
            headers: {
                'X-Request-ID': req.traceId // <--- Use ID from middleware
            }
        });
        if (response.ok) {
            dependencyInfo = await response.json();
        } else {
            dependencyInfo = { error: `Dependency returned ${response.status}` };
        }
    } catch (error) {
        if (error.name === 'DeadlineExceededError') {
            console.warn("Dependency call gave up: overall deadline exceeded");
            dependencyInfo = { error: "upstream_dependency_deadline_exceeded", degraded: true };
        } else if (error.name === 'TimeoutError') {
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

## 4. Deploy and Verify

```bash
scripts/import-day.sh 3 day3

kubectl apply -f k8s/day-3/echo-service-flaky.yaml
kubectl apply -f k8s/day-3/log-service-with-retries.yaml

kubectl rollout status deployment/echo-service
kubectl rollout status deployment/log-service
```

1.  Send 20 requests and see how many came back **enriched** (the dependency finally answered) or **degraded**:
    ```bash
    for i in $(seq 1 20); do
      curl -s localhost:8080/log | grep -q '"error"' && echo degraded || echo enriched
    done | sort | uniq -c
    ```
2.  **Observation**:
    *   `kubectl logs -l app=log-service --tail=30` shows lines like *"Attempt #1 failed: Server returned 500. Retrying in 123ms..."* followed by *"Dependency call succeeded on attempt #2"*.
    *   Almost every request is **enriched**. With a failure rate of 0.5 and 4 attempts, all four fail only 1 time in 16 (about 6 %). Without retries, 1 request in 2 would have been degraded.

> You have successfully masked internal instability from the user!

> `log-service` answers `200 OK` even when the dependency fails (that is graceful degradation from step 2), so the status code is not the signal here. The `enrichment` field and the logs are.

### 4.1 Watch the Deadline Work

Make the dependency **slow** instead of flaky: every attempt now hits the 1 s per-attempt timeout. We also switch the chaos off to see the timeouts alone:

```bash
kubectl set env deployment/echo-service FLAKY_RATE=0 SIMULATE_DELAY_MS=5000
kubectl rollout status deployment/echo-service

time curl -s localhost:8080/log | grep -o '"enrichment":{[^}]*}'
```

The call returns after **about 3 seconds** (the overall deadline), with `"degraded":true` and either `upstream_dependency_timeout` or `upstream_dependency_deadline_exceeded`. Without the overall deadline it would take 4 attempts x 1 s + backoff, more than 4 seconds, and the wait of the user would grow with the number of attempts. Look at `kubectl logs deploy/log-service --tail=10`: the attempts stop when the budget is spent.

> `kubectl logs deploy/log-service` picks one pod. After a rollout, an old pod can still be `Terminating` for a moment, so check `kubectl get pods` if the logs look stale.

Put the flaky service back:

```bash
kubectl set env deployment/echo-service FLAKY_RATE=0.5 SIMULATE_DELAY_MS-
```

---

[Next: The Three Pillars of Observability](./step-05-three-pillars.md)

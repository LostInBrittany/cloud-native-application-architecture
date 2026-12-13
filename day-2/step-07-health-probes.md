# Step 7 – Health Probes: Self-Healing Applications

> Background: [liveness, readiness and startup probes](./concepts.md#liveness-readiness-and-startup-probes), [PID 1, SIGTERM and graceful shutdown](./concepts.md#pid-1-sigterm-and-graceful-shutdown).

![Health probes](/img/day-2/07-health-probes-01.jpg)
---
![Liveness probe](/img/day-2/07-health-probes-02.jpg)
---
![Readiness probe](/img/day-2/07-health-probes-03.jpg)
---
![Startup probe](/img/day-2/07-health-probes-04.jpg)
---

## Concept

In a distributed system, things fail. Processes hang, memory leaks, connections drop.
Kubernetes does not know *how* your application fails unless you tell it.

We use **Health Probes** to give Kubernetes "eyes" into our application:

1.  **LivenessProbe**: "Are you alive?"
    *   If NO: Restart the container.
    *   Use case: Deadlocks, broken states.
2.  **ReadinessProbe**: "Are you ready to handle traffic?"
    *   If NO: Remove IP from the Service (stop sending traffic).
    *   Use case: Initializing, overloaded, or missing dependencies.

---

## 1. The Service Code (v3)

To demonstrate this, we need an application that can report its health... and also one that we can **break**.
The reference implementation in `services/day-2/log-service-step-07` adds, on top of v2:

1.  **`GET /healthz`** (liveness): `200 OK` if the app is healthy, `500` if not.
2.  **`GET /readyz`** (readiness): `200 OK` if the app can take traffic, `503` if not.
3.  **`POST /admin/break`**: sets the internal state to "unhealthy", so `/healthz` returns 500 from now on.
4.  **`POST /admin/unready`** and **`POST /admin/ready`**: toggle readiness without restarting anything.

All the `/admin` endpoints require the `X-API-KEY` header. Read the code:

* **[server.js](../services/day-2/log-service-step-07/server.js)**

### Build and Load

```bash
docker build -t log-service:v3 services/day-2/log-service-step-07
k3d image import log-service:v3 -c day2
```

---

## 2. Liveness and Readiness Probes

The Deployment with both probes is a new file, `k8s/day-2/log-service-v3.yaml` (image `v3`, 2 replicas so that we can see traffic being shifted from one Pod to the other). Read the probe section:

```yaml
          # Restart the container if it is stuck (checks only the process itself)
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 3
            periodSeconds: 3
          # Stop sending traffic when the app cannot serve right now
          readinessProbe:
            httpGet:
              path: /readyz
              port: 8080
            initialDelaySeconds: 2
            periodSeconds: 3
```

* The **liveness** probe calls `/healthz` every 3 seconds. After 3 consecutive failures, the container is **restarted**.
* The **readiness** probe calls `/readyz` every 3 seconds. While it fails, the Pod stays `Running` but receives **no traffic**: its endpoint is marked `ready: false` in the Service's EndpointSlice.

> **Warning: do not make liveness depend on other services.**
> A classic anti-pattern is a liveness endpoint that checks the database (or any other dependency). When the database has a hiccup, **every** Pod fails its liveness probe at the same time, Kubernetes restarts them all, and a small outage becomes a big one (plus a restart storm when the database comes back). Liveness answers only "is **this process** stuck?". Dependencies belong to readiness (and even there, be careful).

Apply it and wait for the rollout:

```bash
kubectl apply -f k8s/day-2/log-service-v3.yaml
kubectl rollout status deployment/log-service
kubectl get pods
```

(For a second or two the old Pod may still show as `Terminating`. Wait until it is gone before the next section, so that `$POD` below is a live Pod.)

---

## 3. The Demo: Break it!

### 3.1 Readiness: Running, but no traffic

1.  **Pick a Pod** and list who receives traffic. The EndpointSlice lists one entry per Pod, with a `ready` condition:

    ```bash
    POD=$(kubectl get pods -l app=log-service -o jsonpath='{.items[0].metadata.name}')
    kubectl get endpointslices -l kubernetes.io/service-name=log-service -o jsonpath='{.items[0].endpoints[?(@.conditions.ready==true)].addresses[0]}'
    ```

    You should see two IP addresses (the two Pods).

2.  **Mark that Pod as not ready.** The `/admin` endpoints are called from *inside* the Pod with `kubectl exec`, so we reach that exact Pod and not a random one behind the load balancer:

    ```bash
    kubectl exec $POD -- wget -qO- --post-data='' --header 'X-API-KEY: secret123' localhost:8080/admin/unready
    ```

3.  **Observe** (give it about 10 seconds):

    ```bash
    kubectl get pods -l app=log-service
    ```

    ```text
    NAME                           READY   STATUS    RESTARTS   AGE
    log-service-6c6d4547dd-2blz4   0/1     Running   0          38s
    log-service-6c6d4547dd-k4qrr   1/1     Running   0          42s
    ```

    The Pod is still `Running` (the container was **not** restarted: `RESTARTS` is 0), but `READY` is `0/1`. Check the EndpointSlice again with the command from step 1: only **one** ready address is left. Then send a few requests; every answer comes from the other Pod:

    ```bash
    for i in 1 2 3 4 5 6; do curl -s localhost:8080 | grep -o '"hostname":"[^"]*"'; done
    ```

4.  **Restore it**:

    ```bash
    kubectl exec $POD -- wget -qO- --post-data='' --header 'X-API-KEY: secret123' localhost:8080/admin/ready
    ```

    A few seconds later the Pod is `1/1` again and back in the EndpointSlice.

### 3.2 Liveness: Kubernetes restarts the container

1.  **Watch the pods** in one terminal:

    ```bash
    kubectl get pods -w
    ```

2.  **Sabotage the application** (in another terminal):

    ```bash
    kubectl exec $POD -- wget -qO- --post-data='' --header 'X-API-KEY: secret123' localhost:8080/admin/break
    ```

3.  **Observe!**

    *   Wait about 10 seconds.
    *   The `livenessProbe` will fail 3 times.
    *   Kubernetes will kill the container.
    *   You will see the **RESTARTS** count increment in your watch window.
    *   The new container starts fresh (healthy).

    You can read the reason in the Pod events:

    ```bash
    kubectl describe pod $POD | grep -E "Unhealthy|Killing"
    ```

### Key Takeaway

Two probes, two different questions:

* **Liveness** fails: Kubernetes **restarts** the container (self-healing).
* **Readiness** fails: Kubernetes **stops sending traffic**, and waits.

You broke the app, and Kubernetes fixed it without you waking up at 3 AM.

### Bonus: shutting down cleanly

Kubernetes also stops pods on every rollout, scale-down and `kubectl delete`: it sends `SIGTERM`, waits up to 30 seconds, then sends `SIGKILL`. In a container, `node` runs as PID 1, and PID 1 has no default signal handlers, so it ignores `SIGTERM` unless the code handles it. Without a handler, every pod would sit in `Terminating` for the full 30 seconds. That is why every service in this course ends with a short `process.on("SIGTERM", ...)` block that closes the HTTP server and exits. Look at the end of `services/day-2/log-service-step-07/server.js`.

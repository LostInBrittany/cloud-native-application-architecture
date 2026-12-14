# Step 2 – Autoscaling & Availability

> Background: [the HPA and the metrics pipeline](./concepts.md#the-horizontal-pod-autoscaler-and-the-metrics-pipeline), [HPA formula and behaviour](./concepts.md#hpa-formula-tolerance-and-behaviour-policies), [disruptions and PDBs](./concepts.md#voluntary-and-involuntary-disruptions-and-poddisruptionbudgets), [cordon and drain](./concepts.md#cordon-and-drain), [startup probes](./concepts.md#startup-probes-for-slow-starts), [in-place resize and VPA](./concepts.md#in-place-pod-resize-and-vpa). QoS classes are in the [Day 2 companion](../day-2/concepts.md#qos-classes).

## Overview

In production, your services face two challenges:
1. **Variable load** - Traffic spikes during peak hours, drops at night
2. **Cluster maintenance** - Nodes get updated, pods get evicted

**The Questions:**
- How do you scale pods automatically based on demand?
- How do you ensure your service stays available during maintenance?
- How do you handle slow-starting applications?

This step covers the production-readiness patterns that keep your services running smoothly.

---

## 1. Horizontal Pod Autoscaler (HPA)

### 1.1 The Problem: Fixed Replicas

In Step 1 we deployed `echo-service` and `log-service` with `replicas: 1`. A fixed number of replicas means:

- Traffic spikes 10x during a sale: the pods saturate and requests queue up
- One pod crashes: there is no spare capacity while it restarts
- Traffic drops at night: you pay for pods that do nothing

(We will look at the `compute-service` deployment in a moment, once we have deployed it.)

### 1.2 The Solution: Horizontal Pod Autoscaler

HPA automatically scales pods based on metrics (CPU, memory, custom metrics).

**How it works:**
1. HPA queries metrics from the Metrics Server
2. Compares current metric value to target
3. Calculates desired replicas: `desiredReplicas = currentReplicas * (currentMetric / targetMetric)`
4. Scales the deployment up or down

### 1.3 Verify Metrics Server

k3s (which k3d uses) ships the Metrics Server. Verify it's running:

```bash
kubectl get deployment metrics-server -n kube-system
```

You should see:
```
NAME             READY   UP-TO-DATE   AVAILABLE   AGE
metrics-server   1/1     1            1           5m
```

Test that metrics are available:

```bash
kubectl top nodes
kubectl top pods -n production
```

You should see CPU and memory usage for nodes and pods (right after the cluster starts it can take a minute before the first numbers appear).

### 1.4 Deploy the Compute Service

First, we need a CPU-intensive service to demonstrate autoscaling. The echo-service is too lightweight to trigger CPU-based scaling.

> **What does this service do?**
> `services/day-4/compute-service` exposes `GET /compute?work=N`. Each "unit of work" is a loop of 100,000 square roots, and the service yields to the event loop between units (with `setImmediate`), so several concurrent requests share the CPU instead of blocking each other. The more concurrent requests, the more CPU is used: exactly what the HPA needs to see. The response contains the `duration` of the computation in milliseconds.
>
> It also **stops computing when the client goes away** (it listens for the response's `close` event). Without that, requests abandoned by a timed-out or stopped load test would keep burning CPU for minutes, and the autoscaler would never see the load disappear.

The image `compute-service:latest` was built and imported in Step 0 (by `scripts/build-all.sh` and `scripts/import-day.sh`). If you modify the code, rebuild and import it again, **and** restart the pods, because `IfNotPresent` never re-pulls a tag the node already has:

```bash
docker build -t compute-service:latest services/day-4/compute-service
k3d image import compute-service:latest -c day4
kubectl rollout restart deployment/compute-service -n production
```

Read the manifest `k8s/day-4/compute-service.yaml` (it has the hardening of Step 1, plus resource requests and limits):

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: compute-service
  namespace: production
  labels:
    app: compute-service
spec:
  replicas: 1
  selector:
    matchLabels:
      app: compute-service
  template:
    metadata:
      labels:
        app: compute-service
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 2000
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: compute-service
          image: compute-service:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: PORT
              value: "8080"
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
            readOnlyRootFilesystem: true
          volumeMounts:
            - name: tmp
              mountPath: /tmp
          resources:
            requests:
              memory: "128Mi"
              cpu: "250m"
            limits:
              memory: "512Mi"
              cpu: "500m"
      volumes:
        - name: tmp
          emptyDir: {}
      automountServiceAccountToken: false
---
apiVersion: v1
kind: Service
metadata:
  name: compute-service
  namespace: production
  labels:
    app: compute-service
spec:
  type: ClusterIP
  selector:
    app: compute-service
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

Deploy it:

```bash
kubectl apply -f k8s/day-4/compute-service.yaml
kubectl rollout status deployment/compute-service -n production
```

The HTTPRoute for `compute-service` was already in `k8s/day-4/httproute-production.yaml`, which we applied in Step 1 (its `/compute` rule was waiting for this Service). No need to touch it.

Now look at the deployment: it is **fixed at 1 replica**.

```bash
kubectl get deployment compute-service -n production
```

```
NAME              READY   UP-TO-DATE   AVAILABLE   AGE
compute-service   1/1     1            1           10s
```

Test it. `work` is the number of units of work (the parameter is `work`, other names are ignored):

```bash
curl "http://production.localhost:8080/compute?work=250"
```

> **If `production.localhost` does not resolve** on your machine, use the Host header: `curl -H "Host: production.localhost" "http://localhost:8080/compute?work=250"`.

**How long does a request take?** We want requests of about **200 ms**: long enough to use real CPU, short enough that a load test finishes quickly. The duration depends on your machine and on the 500m CPU limit of the pod. Measure yours with `oha`, a small HTTP load generator (`brew install oha` on macOS; on Linux download a release binary from the project's GitHub page or use `cargo install oha`; alternatives: `k6`, `wrk`). With a single connection (`-c 1`), the average latency is the duration of one request:

```bash
oha -n 20 -c 1 --no-tui -H "Host: production.localhost" "http://127.0.0.1:8080/compute?work=250"
```

On the author's laptop, `work=250` gives an average of about 200 ms (`work=150` about 120 ms, `work=300` about 245 ms). If yours is much faster or slower, adjust `work` and use your value below. We pass the `Host` header explicitly because `*.localhost` names are not resolved the same way on every operating system.

### 1.5 Create an HPA

The manifest `k8s/day-4/compute-service-hpa.yaml`:

```yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: compute-service-hpa
  namespace: production
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: compute-service
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: AverageValue
          averageValue: 200m # Scale when average CPU > 200m
  behavior:
    scaleDown:
      stabilizationWindowSeconds: 60  # Wait 60s before scaling down
      policies:
        - type: Percent
          value: 50  # Scale down by max 50% of current pods
          periodSeconds: 15
    scaleUp:
      stabilizationWindowSeconds: 0  # Scale up immediately
      policies:
        - type: Percent
          value: 100  # Double the pods
          periodSeconds: 15
        - type: Pods
          value: 4  # Or add 4 pods
          periodSeconds: 15
      selectPolicy: Max  # Use whichever gives more pods
```

**Why use `AverageValue` instead of `Utilization`?**

There are two ways to configure CPU-based HPA:

1. **`Utilization` (percentage-based)**: Scales based on % of CPU *requests*
   - Example: `averageUtilization: 50` means "scale when CPU > 50% of the request"
   - Problem: If request is 100m but pods use 500m, that's 500% utilization!
   - Can cause unexpected scaling behavior

2. **`AverageValue` (absolute)**: Scales based on absolute CPU usage
   - Example: `averageValue: 200m` means "scale when average CPU > 200 millicores"
   - Clearer and more predictable
   - **This is what we're using**

**How HPA decides when to scale:**

The HPA uses this formula to calculate desired replicas:

```
desiredReplicas = ceil(currentReplicas * (currentMetricValue / targetMetricValue))
```

For example, if you have:
- **2 current replicas**
- **Current CPU: 250m** (averaged across all pods)
- **Target CPU: 200m**

Then: `desiredReplicas = ceil(2 * (250 / 200)) = ceil(2.5) = 3 replicas`

The HPA checks metrics every **15 seconds** by default. It ignores small differences (a tolerance of 10% around the target), to avoid reacting to noise.

**How the scaling behavior policies work:**

The formula says **how many replicas we want**. The `behavior` section limits **how fast we are allowed to get there**. Each policy is a **ceiling on the change** within its `periodSeconds`, not a goal to reach: the HPA never scales further than the formula asks, it only refuses to go faster than the policies allow.

**Scale Up policies:**
```yaml
stabilizationWindowSeconds: 0  # Scale up immediately when needed
policies:
  - type: Percent
    value: 100  # At most +100% of the current pods per period
    periodSeconds: 15
  - type: Pods
    value: 4    # At most +4 pods per period
    periodSeconds: 15
selectPolicy: Max  # Of the two ceilings, apply the one that allows MORE
```

Example: you have 2 pods and the formula asks for 10.
- Policy 1 allows 2 + 100% of 2 = 2 + 2 → at most 4 pods
- Policy 2 allows 2 + 4 → at most 6 pods
- `selectPolicy: Max` keeps the more permissive ceiling: this first step goes to **6 pods** (not 10)
- 15 seconds later, if the formula still asks for more, the ceiling is recomputed from 6 pods: 6 + 6 = 12 (Percent) or 6 + 4 = 10 (Pods), so the HPA can now reach 10

If the formula asks for only 3 pods, the HPA goes to 3: the ceiling is never a target.

**Scale Down policies:**
```yaml
stabilizationWindowSeconds: 60  # Look at the last 60 seconds before scaling down
policies:
  - type: Percent
    value: 50   # At most -50% of the current pods per period
    periodSeconds: 15
```

The **stabilization window** is how the HPA avoids flapping: when scaling down, it takes the **highest** recommendation of the last 60 seconds, so a short dip in load does not remove pods. Once the load has been low for the whole window, the Percent policy limits the speed: at most 50% of the current pods are removed every 15 seconds.

Example: you have 6 pods and the load disappears:
- For the first 60 seconds nothing happens (the window still remembers the load)
- Then, at most 50% per 15 seconds: 6 → 3 → 2 (the minimum, `minReplicas: 2`)

**What this achieves:**
- Maintains between 2 and 10 replicas
- Targets an average of 200m CPU per pod
- Scales up aggressively (the ceiling is the larger of "double" and "+4 pods")
- Scales down conservatively (after 60 s of low load, at most half of the pods every 15 s)

Apply it:

```bash
kubectl apply -f k8s/day-4/compute-service-hpa.yaml
```

Check the HPA status:

```bash
kubectl get hpa -n production
```

You should see:
```
NAME                   REFERENCE                    TARGETS        MINPODS   MAXPODS   REPLICAS   AGE
compute-service-hpa    Deployment/compute-service   cpu: 1m/200m   2         10        2          10s
```

**Note:** The TARGETS column may initially show `<unknown>/200m` for 15-30 seconds while the Metrics Server collects the first CPU metrics. Wait a moment and check again.

The deployment now has **2 replicas** (the minimum). The HPA took control of the replica count: from now on, the `replicas: 1` in the Deployment manifest is ignored (remember this for Step 4).

### 1.6 Test Load-Based Scaling

Generate load with `oha` (installed in 1.4): **20 concurrent connections for 60 seconds**, each request asking for about 200 ms of work (use the `work` value you measured):

```bash
oha -z 60s -c 20 -H "Host: production.localhost" "http://127.0.0.1:8080/compute?work=250"
```

**Why these parameters?**
- `-c 20`: 20 requests in flight at any time, enough to saturate the CPU of 2 pods (each is limited to 500m)
- `-z 60s`: the test stops by itself after 60 seconds, and the load disappears **completely**, so we can watch the scale-down too
- `work=250`: a bounded request of about 200 ms. (An enormous `work` value would produce requests that never finish: the CPU never drops, new pods get no useful traffic, and you would never see a scale-down.)
- `-H "Host: ..."`: selects the HTTPRoute of `production.localhost` without relying on name resolution

While the load runs, watch the HPA in another terminal:

```bash
kubectl get hpa -n production -w
```

You should see something like (exact numbers vary):
```
NAME                  REFERENCE                    TARGETS          MINPODS   MAXPODS   REPLICAS
compute-service-hpa   Deployment/compute-service   cpu: 3m/200m     2         10        2
compute-service-hpa   Deployment/compute-service   cpu: 480m/200m   2         10        2
compute-service-hpa   Deployment/compute-service   cpu: 480m/200m   2         10        6
compute-service-hpa   Deployment/compute-service   cpu: 240m/200m   2         10        6
compute-service-hpa   Deployment/compute-service   cpu: 190m/200m   2         10        6
```

Each pod is capped at 500m by its CPU limit, so with 20 requests in flight the 2 pods are saturated (the TARGETS column shows the **average per pod**). The HPA reacts by adding pods (here 2 → 6 in one step, the ceiling computed in 1.5). The new pods take their share of the traffic and the average goes down. Your path may differ: the metrics lag behind the load, so you may see 2 → 4 → 5 and then a jump towards 10 even though the load has just ended. The scale-down below brings it back to 2 all the same.

**Watch the pods scale:**

```bash
kubectl get pods -n production -l app=compute-service -w
```

**Now watch the scale-down.** When `oha` finishes, leave the HPA watch open. The metrics lag by about 30 seconds, then the 60-second stabilization window applies, then the replicas go down by half every 15 seconds. In our test the deployment was back to **2 replicas about 2 minutes after the end of the load** (allow up to 5 minutes).

```
compute-service-hpa   Deployment/compute-service   cpu: 1m/200m     2         10        6
compute-service-hpa   Deployment/compute-service   cpu: 0/200m      2         10        3
compute-service-hpa   Deployment/compute-service   cpu: 0/200m      2         10        2
```

If the replicas never go down, check `kubectl top pods -n production`: pods that still burn CPU after the end of the load test mean that something keeps sending (or computing) requests.

**Describe the HPA for details:**

```bash
kubectl describe hpa compute-service-hpa -n production
```

You'll see events like:
```
Events:
  Type    Reason             Age   From                       Message
  ----    ------             ----  ----                       -------
  Normal  SuccessfulRescale  4m    horizontal-pod-autoscaler  New size: 6; reason: cpu resource utilization (percentage of request) above target
  Normal  SuccessfulRescale  2m    horizontal-pod-autoscaler  New size: 3; reason: All metrics below target
  Normal  SuccessfulRescale  2m    horizontal-pod-autoscaler  New size: 2; reason: All metrics below target
```

### 1.7 Optional (for fast finishers): In-Place Pod Resize

The HPA changes the **number** of pods (horizontal scaling). Sometimes you want to change the **size** of a pod instead (vertical scaling). Historically, changing a pod's CPU or memory meant recreating it. Since Kubernetes 1.35, **in-place pod resize** is generally available: you change the resources of a running pod through its `resize` subresource, and the container keeps running.

Pick a `compute-service` pod and raise its CPU request from 250m to 300m (the limit is 500m, so the new request is allowed):

```bash
POD=$(kubectl get pods -n production -l app=compute-service -o jsonpath='{.items[0].metadata.name}')

kubectl patch pod $POD -n production --subresource resize --patch \
  '{"spec":{"containers":[{"name":"compute-service","resources":{"requests":{"cpu":"300m"}}}]}}'

# What the pod asks for, and what the container actually got
kubectl get pod $POD -n production -o jsonpath='{.spec.containers[0].resources.requests.cpu}{"\n"}'
kubectl get pod $POD -n production -o jsonpath='{.status.containerStatuses[0].resources.requests.cpu}{"\n"}'

# The proof: the container was NOT restarted
kubectl get pod $POD -n production -o jsonpath='{.status.containerStatuses[0].restartCount}{"\n"}'
# Result: 0
```

Both values show `300m` and the restart count stays `0`. This only changed that one pod: the Deployment template still says `250m`, so the next rollout recreates pods with the original value (to make the change permanent you edit the manifest).

**The concept: VPA.** The **Vertical Pod Autoscaler** is the controller that automates this: it observes the real consumption of your pods and recommends (or applies) better `requests`. Before in-place resize, applying a recommendation meant evicting the pod; with resize, a VPA can adjust running pods without restarting them. VPA is an add-on that is not installed in k3s, so we will not deploy it. Keep in mind that HPA and VPA should not both act on the same metric (CPU) of the same workload.

---

## 2. Pod Disruption Budgets (PDB)

### 2.1 The Problem: Voluntary Disruptions

Kubernetes performs maintenance that evicts pods:
- Node drains (upgrades, scaling down)
- Cluster autoscaler removing nodes
- Manual `kubectl drain`

**Without PDB:** All your pods could be evicted at once, causing downtime.

### 2.2 The Solution: Pod Disruption Budgets

PDB ensures a minimum number of pods stay available during voluntary disruptions.

The manifest `k8s/day-4/compute-service-pdb.yaml`:

```yaml
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: compute-service-pdb
  namespace: production
spec:
  minAvailable: 1  # At least 1 pod must remain available
  selector:
    matchLabels:
      app: compute-service
```

**Alternative approaches:**

```yaml
# Option 1: Minimum available (what we're using)
minAvailable: 1

# Option 2: Maximum unavailable
maxUnavailable: 1

# Option 3: Percentage
minAvailable: 50%  # At least 50% of pods must be available
```

Apply it:

```bash
kubectl apply -f k8s/day-4/compute-service-pdb.yaml
```

### 2.3 Test PDB Protection

Check current pods and which nodes they're on:

```bash
kubectl get pods -n production -l app=compute-service -o wide
```

You should see output like:
```
NAME                               READY   STATUS    NODE
compute-service-658d9c9cc-abc12    1/1     Running   k3d-day4-agent-0
compute-service-658d9c9cc-def34    1/1     Running   k3d-day4-agent-1
```

Note which nodes have `compute-service` pods. You should have at least 2 pods (the HPA minimum). The pods may also be on `k3d-day4-server-0`: in k3s, the server node runs workloads too.

**Simulate a node drain:**

To see the PDB in action, you need to drain a node that **has** `compute-service` pods on it.

```bash
# Pick an AGENT node that runs a compute-service pod
# (never drain k3d-day4-server-0: it also runs Traefik, CoreDNS and the metrics-server)
NODE_TO_DRAIN=$(kubectl get pods -n production -l app=compute-service -o jsonpath='{range .items[*]}{.spec.nodeName}{"\n"}{end}' | grep agent | head -1)

echo "Draining node: $NODE_TO_DRAIN"

# Drain the node
kubectl drain $NODE_TO_DRAIN --ignore-daemonsets --delete-emptydir-data
```

If the command prints nothing for `NODE_TO_DRAIN` (both pods happen to be on the server node), pick any agent instead: `NODE_TO_DRAIN=$(kubectl get nodes -l '!node-role.kubernetes.io/control-plane' -o jsonpath='{.items[0].metadata.name}')`.

**What happens:**

1. **If the pods are on different nodes:**
   - Kubernetes evicts the pod on the drained node
   - The other pod remains running (satisfies `minAvailable: 1`), and the Deployment creates a replacement on another node
   - The drain succeeds

2. **If both pods are on the same node:**
   - Kubernetes evicts one pod (the budget allows it), then tries the second
   - The PDB blocks the second eviction until the replacement is ready somewhere else
   - You'll see: `error when evicting pods/... Cannot evict pod as it would violate the pod's disruption budget`, retried every few seconds

The drained node is now cordoned. Put it back in service before going on (Section 2.5 explains why):

```bash
kubectl uncordon $NODE_TO_DRAIN
```

### 2.4 Optional (for fast finishers): See the PDB Block a Drain

Force **all** the pods onto one node, then try to drain it:

```bash
# Pick an agent node (any one will do: we force the pods onto it)
NODE_TO_DRAIN=$(kubectl get nodes -l '!node-role.kubernetes.io/control-plane' -o jsonpath='{.items[0].metadata.name}')

# Add a node affinity to force all pods to that node
kubectl patch deployment compute-service -n production --type='json' -p='[
  {
    "op": "add",
    "path": "/spec/template/spec/affinity",
    "value": {
      "nodeAffinity": {
        "requiredDuringSchedulingIgnoredDuringExecution": {
          "nodeSelectorTerms": [{
            "matchExpressions": [{
              "key": "kubernetes.io/hostname",
              "operator": "In",
              "values": ["'$NODE_TO_DRAIN'"]
            }]
          }]
        }
      }
    }
  }
]'

# Wait for the new pods to be ready on that node
kubectl rollout status deployment/compute-service -n production

# Now try to drain that node: the PDB will block it
kubectl drain $NODE_TO_DRAIN --ignore-daemonsets --delete-emptydir-data --timeout=30s
```

The drain fails after 30 seconds: the budget protects the last pod, and with the node cordoned the replacement cannot be scheduled on the same node.

### 2.5 Understanding Cordon and Uncordon

When you drain a node, Kubernetes actually performs two operations:

1. **Cordon**: Marks the node as unschedulable (no new pods can be placed on it)
2. **Drain**: Evicts existing pods from the node

After draining, the node remains **cordoned** – it won't accept new pods until you **uncordon** it.

**Check node status:**

```bash
kubectl get nodes
```

You'll see:
```
NAME                STATUS                     ROLES           AGE
k3d-day4-agent-0    Ready,SchedulingDisabled   <none>          1h
k3d-day4-agent-1    Ready                      <none>          1h
k3d-day4-server-0   Ready                      control-plane   1h
```

Notice `SchedulingDisabled` – this means the node is cordoned.

**What this means:**
- Existing pods on other nodes keep running
- New pods (from scaling, restarts) won't be scheduled to the cordoned node
- The node is "offline" for scheduling purposes

**To make the node available again, you must uncordon it:**

```bash
kubectl uncordon $NODE_TO_DRAIN
```

**Clean up the test** (if you did the optional part):

```bash
# Remove the node affinity
kubectl patch deployment compute-service -n production --type='json' -p='[{"op": "remove", "path": "/spec/template/spec/affinity"}]'

# Uncordon every node (harmless on nodes that are not cordoned)
kubectl uncordon $(kubectl get nodes -o name)

# Check: all three nodes Ready, none SchedulingDisabled
kubectl get nodes
```

**Check PDB status:**

```bash
kubectl get pdb -n production
```

Output:
```
NAME                  MIN AVAILABLE   MAX UNAVAILABLE   ALLOWED DISRUPTIONS   AGE
compute-service-pdb   1               N/A               1                     5m
```

`ALLOWED DISRUPTIONS: 1` means we can safely evict 1 pod while maintaining our minAvailable.

**Describe the PDB for details:**

```bash
kubectl describe pdb compute-service-pdb -n production
```

You'll see:
```
Status:
  Current Number Scheduled:        2
  Desired Healthy:                 1
  Disruptions Allowed:             1
  Expected Pods:                   2
  Observed Generation:             1
```

This confirms that with 2 pods running, we can disrupt 1 pod while keeping 1 available.

---

## 3. Startup Probes for Slow-Starting Applications

### 3.1 The Problem: Slow Initialization

Some applications take time to start:
- Loading large datasets
- Connecting to external services
- Compiling/warming up caches

**The issue with liveness probes:**
- If liveness probe timeout is too short: Kubernetes kills the pod during legitimate startup
- If liveness probe timeout is too long: Kubernetes waits too long to detect actual failures

### 3.2 The Solution: Startup Probes

Startup probes handle slow initialization separately from runtime health checks.

**How it works:**
1. **Startup probe** runs first (with longer timeout/more attempts)
2. Once startup probe succeeds, it stops running
3. **Liveness and readiness probes** take over for runtime health

### 3.3 Example: Slow-Starting Service

The slow-starting service is already provided: `services/day-4/echo-service-slow-start` is the hardened echo-service plus a simulated 30-second initialization (configurable with `STARTUP_DELAY_MS`). During those 30 seconds the application is up (it listens and answers), but it is **not initialized**, like a real application loading data or warming caches. It exposes this through two endpoints, which in the code are:

```javascript
app.get('/startup', (req, res) => {
    if (isStartupComplete) {
        res.status(200).send('ready');
    } else {
        res.status(503).send('starting');
    }
});
```

and:

```javascript
app.get("/healthz", (_req, res) => {
    if (isStartupComplete) {
        res.status(200).send("ok");
    } else {
        res.status(503).send("starting");
    }
});
```

Both answer **503 until the initialization is complete**. That is what makes the demonstration meaningful: if `/healthz` answered 200 right away, the liveness probe would never fail, whatever the startup probe does.

(The chaos monkey from Day 3 is still in this code, and the manifest disables it with `FLAKY_RATE=0`, as in Step 1.)

The image `echo-service-slow-start:latest` was built and imported in Step 0 (after a code change you would rebuild, import, and `kubectl rollout restart deployment/echo-service-slow`).

**The deployment.** The manifest `k8s/day-4/echo-service-slow-start.yaml` deploys it under **its own name**, `echo-service-slow`, so that it does not overwrite the `echo-service` of Step 1:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: echo-service-slow
  namespace: production
  labels:
    app: echo-service-slow
spec:
  replicas: 1
  selector:
    matchLabels:
      app: echo-service-slow
  template:
    metadata:
      labels:
        app: echo-service-slow
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 2000
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: echo-service-slow
          image: echo-service-slow-start:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_NAME
              value: "echo-service-slow"
            - name: PORT
              value: "8080"
            - name: STARTUP_DELAY_MS
              value: "30000"  # 30 seconds
            - name: FLAKY_RATE
              value: "0"
            - name: OTEL_SERVICE_NAME
              value: "echo-service-slow"
            - name: OTEL_EXPORTER_OTLP_ENDPOINT
              value: "http://tempo.monitoring.svc.cluster.local:4317"
            - name: OTEL_EXPORTER_OTLP_PROTOCOL
              value: "grpc"
            - name: OTEL_TRACES_EXPORTER
              value: "none"  # Day 4 has no Tempo: "otlp" here would only log exporter errors
            - name: OTEL_METRICS_EXPORTER
              value: "none"
            - name: OTEL_LOGS_EXPORTER
              value: "none"
            - name: OTEL_NODE_DISABLED_INSTRUMENTATIONS
              value: "fs"
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
            readOnlyRootFilesystem: true
          volumeMounts:
            - name: tmp
              mountPath: /tmp
          resources:
            requests:
              memory: "32Mi"
              cpu: "50m"
            limits:
              memory: "128Mi"
              cpu: "200m"
          # Startup probe: More lenient, only runs during startup
          startupProbe:
            httpGet:
              path: /startup
              port: 8080
            initialDelaySeconds: 0
            periodSeconds: 5
            timeoutSeconds: 3
            failureThreshold: 10  # 10 attempts * 5s = 50s max startup time
          # Liveness probe: Stricter, runs after startup
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 5
            periodSeconds: 10
            timeoutSeconds: 3
            failureThreshold: 3  # Kill pod after 3 failed checks
          # Readiness probe: Determines if pod receives traffic
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 0
            periodSeconds: 5
            timeoutSeconds: 3
            failureThreshold: 2
      volumes:
        - name: tmp
          emptyDir: {}
      automountServiceAccountToken: false
---
apiVersion: v1
kind: Service
metadata:
  name: echo-service-slow
  namespace: production
  labels:
    app: echo-service-slow
spec:
  type: ClusterIP
  selector:
    app: echo-service-slow
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

Notice the three probes:
- the **startup probe** (`/startup`) gets up to 50 seconds (10 attempts every 5 s) to succeed. While it runs, the other probes are **disabled**
- the **liveness probe** (`/healthz`) kills the container after 3 failures in a row (30 s)
- the **readiness probe** (`/healthz`) decides whether the pod receives traffic

**Deploy and watch:**

```bash
kubectl apply -f k8s/day-4/echo-service-slow-start.yaml

# Watch the pod start
kubectl get pods -n production -l app=echo-service-slow -w
```

You'll see:
```
NAME                                READY   STATUS              RESTARTS   AGE
echo-service-slow-xxxxxxxxx-xxxxx   0/1     ContainerCreating   0          0s
echo-service-slow-xxxxxxxxx-xxxxx   0/1     Running             0          6s
...
echo-service-slow-xxxxxxxxx-xxxxx   0/1     Running             0          36s
echo-service-slow-xxxxxxxxx-xxxxx   1/1     Running             0          42s
```

The pod stays `0/1` (not ready) during startup, then becomes `1/1` after the startup probe succeeds, with **0 restarts**. In the events (`kubectl describe pod`) you will see a few `Startup probe failed: ... 503` warnings: they are expected, and harmless.

### 3.4 Test It: What Happens Without Startup Probe?

To see why startup probes are essential, let's remove the startup probe from the running deployment.

**Temporarily remove the startup probe:**

```bash
kubectl patch deployment echo-service-slow -n production --type='json' -p='[
  {
    "op": "remove",
    "path": "/spec/template/spec/containers/0/startupProbe"
  }
]'
```

**Watch the pod restart loop:**

```bash
kubectl get pods -n production -l app=echo-service-slow -w
```

The change triggers a rolling update: the old pod (with the startup probe) stays `1/1` while the new pod (without) struggles:
```
NAME                                READY   STATUS    RESTARTS      AGE
echo-service-slow-5d5b6f668b-f65zg  0/1     Running   0             31s
echo-service-slow-7b48b7fc48-84gds  1/1     Running   0             96s
echo-service-slow-5d5b6f668b-f65zg  0/1     Running   1 (10s ago)   41s    <- Restarted!
echo-service-slow-5d5b6f668b-f65zg  0/1     Running   2 (10s ago)   71s    <- Restarted again!
```

**Why?** Now the liveness probe starts checking `/healthz` after 5 seconds (`initialDelaySeconds`). But the application is still in its 30-second initialization, so `/healthz` answers 503. After 3 failed checks (`failureThreshold: 3`, one every 10 s), the kubelet kills the container, which restarts... and starts a new 30-second initialization that can never finish before the next kill. A permanent restart loop.

**Check the events:**

```bash
kubectl describe pod -n production -l app=echo-service-slow | grep -E "Unhealthy|Killing"
```

You'll see:
```
  Warning  Unhealthy  31s (x6 over 81s)  kubelet  Liveness probe failed: HTTP probe failed with statuscode: 503
  Warning  Unhealthy  31s (x10 over 80s) kubelet  Readiness probe failed: HTTP probe failed with statuscode: 503
  Normal   Killing    1s (x3 over 61s)   kubelet  Container echo-service-slow failed liveness probe, will be restarted
```

**Restore the startup probe:**

```bash
kubectl apply -f k8s/day-4/echo-service-slow-start.yaml
```

The Deployment goes back to the manifest. The new pod starts successfully because the startup probe gives it 50 seconds (10 attempts × 5 s) to complete its initialization, **with no restart**, and the stuck pod is replaced.

---

## 4. Quality of Service (QoS) Classes

### 4.1 The Problem: Resource Contention

Imagine a node that runs low on memory. Two different things can happen, and it is important not to confuse them:

* **At scheduling time:** a **new pod** does not fit on any node (the scheduler compares its *requests* with what is left). The scheduler does **not** evict anything to make room (except for higher-priority pods, a different mechanism): the new pod simply stays `Pending`. This is why `requests` matter: they are what the scheduler reserves.
* **At run time:** pods use more memory than they requested (they are allowed to burst up to their limit), and the **node itself** runs out of memory. The **kubelet** then performs a **node-pressure eviction** to protect the node, and the Linux kernel may OOM-kill processes.

**The question:** when the node is under memory pressure, which pods are the first to go?

This is where **Quality of Service (QoS) classes** come in.

### 4.2 The Three QoS Classes

Kubernetes automatically assigns a QoS class to every pod based on how you configure resource requests and limits:

| Class | Configuration | Under node pressure | Use Case |
|-------|--------------|-------------------|----------|
| **Guaranteed** | `requests == limits` for CPU and memory, in every container | **Last** to be targeted | Critical services (databases, auth) |
| **Burstable** | Has requests or limits, but not Guaranteed | **Middle** | Most production services |
| **BestEffort** | No requests or limits at all | **First** | Batch jobs, dev/test pods |

**How Kubernetes assigns QoS:**

1. **Guaranteed**: Every container must have:
   - Memory request == memory limit
   - CPU request == CPU limit

2. **Burstable**: At least one container has a memory or CPU request/limit, but the pod is not Guaranteed

3. **BestEffort**: No container has any requests or limits

### 4.3 Check Current QoS

Let's see what QoS class our pods have:

```bash
kubectl get pods -n production -o custom-columns=NAME:.metadata.name,QOS:.status.qosClass
```

You should see:
```
NAME                              QOS
compute-service-658d9c9cc-abc12   Burstable
echo-service-xxxxxxxxx-xxxxx      Burstable
```

**Why Burstable?** Our compute-service pods have:
- Requests: `memory: 128Mi, cpu: 250m`
- Limits: `memory: 512Mi, cpu: 500m`
- Since requests ≠ limits → **Burstable**

**What this means:**
- The scheduler reserves 128Mi memory and 250m CPU for the pod
- The pod can burst up to 512Mi memory and 500m CPU if available
- If the node runs out of memory, Burstable pods that use **more than they requested** are the next candidates for eviction (after BestEffort pods)

### 4.4 Example: Guaranteed QoS

For critical services, you want **Guaranteed** QoS to make them the last candidates for eviction:

```yaml
resources:
  requests:
    memory: "256Mi"
    cpu: "200m"
  limits:
    memory: "256Mi"  # Same as requests
    cpu: "200m"      # Same as requests
```

**What this achieves:**
- The pod gets **exactly** 256Mi memory and 200m CPU
- The scheduler **reserves** these resources (no overcommitment for this pod)
- The pod can never use more memory than it requested, so it is the least likely to be evicted or OOM-killed because of *other* pods' behaviour
- No bursting allowed (can't use more than reserved)

**Trade-off:** Less efficient resource usage (no overcommitment), but maximum stability. Note that "least likely" is not "never": a node that is really out of resources, or a pod that exceeds its own limit, can still lose pods.

### 4.5 Example: BestEffort QoS

For non-critical batch jobs:

```yaml
# No resources section at all
containers:
  - name: batch-job
    image: my-batch-processor:1.0
```

**What this means:**
- The pod can use **any available resources**
- It is the **first** to be evicted when the node is under pressure
- Good for: batch processing, CI/CD jobs, dev/test environments

### 4.6 Real-World Scenario: Node Memory Pressure

**Setup:** a node with 4GB of RAM runs three pods:
- Pod A (Guaranteed): requests = limits = 1GB
- Pod B (Burstable): requests = 512MB, limits = 2GB
- Pod C (BestEffort): no requests or limits

**Scenario 1: Normal operation**
- Pod A uses 1GB (it can't use more)
- Pod B uses 1.5GB (bursting above its request)
- Pod C uses 500MB
- Total: 3GB / 4GB. All pods are fine.

**Scenario 2: The node runs low on memory (the kubelet's eviction threshold is reached)**

The kubelet evicts pods, ranking them by:
1. **Are they using more memory than they requested?** (Pod C requested nothing, Pod B exceeds its request, Pod A does not)
2. Their **priority** (`priorityClassName`)
3. How far their usage is above their request

So the likely order is **Pod C (BestEffort) first**, then Pod B (Burstable, above its request), and Pod A last. QoS is not the formula itself, but a pod that requests more and stays within its request is naturally ranked later.

**Scenario 3: A sudden spike (the kubelet is too slow)**

If memory runs out faster than the kubelet can react, the **kernel OOM killer** acts instead. It picks processes using a score derived from the QoS class: Guaranteed pods get the lowest chance of being chosen, BestEffort pods the highest.

### 4.7 When to Use Each QoS Class

**Guaranteed** (requests == limits):
- Critical services: databases, auth, payment processing
- Services with predictable, stable resource needs
- When you can't tolerate being the first victim of a node under pressure
- Wastes resources if the pod doesn't use its full allocation

**Burstable** (requests < limits):
- Most production services (recommended default)
- Services with variable load
- Good balance of efficiency and reliability
- May be evicted under pressure, especially if bursting

**BestEffort** (no requests/limits):
- Batch jobs, CI/CD pipelines
- Development/testing pods
- Non-critical background tasks
- First to be killed under any pressure

---

## 5. Putting It All Together

You now have production-ready availability patterns:

**compute-service with full production setup:**

```bash
kubectl get deployment compute-service -n production
kubectl get hpa compute-service-hpa -n production
kubectl get pdb -n production
kubectl describe pod -n production -l app=compute-service | grep "QoS Class"
```

**What this achieves:**

1. **Autoscaling (HPA)**: Scales 2-10 replicas based on absolute CPU (200m target)
2. **CPU-Intensive Workload**: Performs mathematical calculations that yield to the event loop and stop when the client leaves
3. **Resource QoS**: Burstable class with appropriate requests (250m CPU, 128Mi memory)
4. **Security Hardening**: Runs as non-root, read-only filesystem, dropped capabilities

**Test the full setup:**

```bash
# Generate load for 60 seconds (use the work value you measured in 1.4)
oha -z 60s -c 20 -H "Host: production.localhost" "http://127.0.0.1:8080/compute?work=250"

# Watch scaling
kubectl get hpa -n production -w

# Monitor pods
kubectl get pods -n production -l app=compute-service -w

# Check resource usage
kubectl top pods -n production -l app=compute-service
```

---

## 6. Summary & Best Practices

### Key Concepts

1. **HPA**: Automatically scales pods based on metrics
2. **PDB**: Protects availability during voluntary disruptions
3. **Startup Probes**: Handle slow initialization separately from runtime health
4. **QoS Classes**: Control pod eviction priority under resource pressure

### Production Checklist

- [ ] HPA configured with appropriate min/max replicas
- [ ] HPA uses realistic target metrics (absolute values like 200m CPU, or 50-70% utilization)
- [ ] PDB ensures minimum availability (at least 1 pod, or 50%)
- [ ] Startup probes for services that take >10s to start
- [ ] Liveness probes detect hung/deadlocked processes
- [ ] Readiness probes prevent traffic to unhealthy pods
- [ ] Resources have both requests and limits (Burstable QoS)
- [ ] Critical services use Guaranteed QoS
- [ ] Right-size requests with real measurements (in-place resize, VPA)

### Common Pitfalls

**HPA:**
- Using `Utilization` with low CPU requests → unexpected scaling (use `AverageValue` instead)
- Target too low (e.g., 20% CPU or 50m) → constant scaling noise
- Min replicas = 1 → no redundancy, vulnerable to pod failures
- No scale-down stabilization → pods thrash up and down

**PDB:**
- `minAvailable` too high → prevents drains, blocks maintenance
- No PDB → all pods can be evicted simultaneously

**Probes:**
- Startup probe missing → pods killed during legitimate startup
- Liveness probe too sensitive → pods restart unnecessarily
- Readiness probe missing → traffic sent to unhealthy pods

**Resources:**
- No limits → one pod can starve others
- Limits too low → pods killed by OOM
- No requests → scheduler can't make good decisions

---

## Next Steps

You've hardened your services for production availability. Next:

**Step 3: Access Control (RBAC)** - Secure your applications with Least Privilege identity.

[Continue to Step 3: Access Control & Least Privilege](./step-03-access-control.md)

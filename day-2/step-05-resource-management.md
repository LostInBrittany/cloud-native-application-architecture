# Step 5 – Resource Management: Requests and Limits

> Background: [requests and limits](./concepts.md#requests-and-limits), [CPU throttling vs OOMKill](./concepts.md#cpu-throttling-vs-oomkill), [QoS classes](./concepts.md#qos-classes), [requests without CPU limits](./concepts.md#requests-without-cpu-limits).

![Resource Management](/img/day-2/05-resource-management-01.jpg)
--- 
![Requests & Limits](/img/day-2/05-resource-management-02.jpg)
---
![What if a pod uses too many resources?](/img/day-2/05-resource-management-03.jpg)
---
![Resource quota](/img/day-2/05-resource-management-04.jpg)
---
![Limit range](/img/day-2/05-resource-management-05.jpg)
---
![Verifying resource usage](/img/day-2/05-resource-management-06.jpg)
---

## Concept

Kubernetes schedules Pods based on **resource specifications**.
If you don't specify them, Kubernetes treats your pod as "Best Effort" – it gets whatever is left over, and is the first to be killed when things get tight.

Two key concepts:

1.  **Requests**: What the Pod *needs* to run. Kubernetes uses this for **scheduling**.
2.  **Limits**: The maximum the Pod *may consume*. Kubernetes uses this for **enforcement** (throttling or killing).

Key idea:

> Kubernetes is a **scheduler**, not a magician. It needs to know size requirements to pack boxes efficiently.

---

## 1. CPU Starvation (Throttling)

Refresher: **CPU is a compressible resource**.
If a process tries to use more CPU than its limit, Kubernetes **throttles** it (slows it down). It does *not* kill it.

### Hands-on

We have a service that calculates prime numbers in an infinite loop. It wants to eat 100% of a CPU core.

Deploy it with a strict limit (200 millicores):

First build the image and import it into the cluster (the manifest uses the local image `prime-numbers:latest`; `scripts/import-day.sh 2 day2` from Step 0 imports it too):

```bash
docker build -t prime-numbers:latest services/day-2/prime_numbers
k3d image import prime-numbers:latest -c day2
kubectl apply -f k8s/day-2/prime-numbers.yaml
```

Check the pod status:

```bash
kubectl get pods
```

Check resource usage (might take a minute to show up):

```bash
kubectl top pod -l app=cpu-stress-test
```

You should see it capped around `200m` (or 0.2 cores).

### Relaxing the Limit

Let's give it more power. Edit the deployment:

```bash
kubectl edit deployment cpu-stress-test
```

Change `limits.cpu` from `200m` to `1000m` (1 core). Keys to edit:

```yaml
        resources:
          limits:
            cpu: 1000m
```

Save and exit. K8s will restart the pod with new config.
Wait a moment, then check `kubectl top pod` again.

**Observation**: The new pod should be consuming much more CPU (up to 1000m or whatever your node allows).

---

## 2. Memory OOM (Killing)

Refresher: **Memory is an incompressible resource**.
You cannot "slow down" memory usage. If a process needs RAM and hits its limit, the kernel **kills** it (OOMKilled).

### Hands-on

We have a service `memory-grabber` that allocates RAM in a loop.

Deploy it with a small limit (100Mi):

Same pattern: build, import, apply.

```bash
docker build -t memory-grabber:latest services/day-2/memory_grabber
k3d image import memory-grabber:latest -c day2
kubectl apply -f k8s/day-2/memory-grabber.yaml
```

Watch the pods:

```bash
kubectl get pods -w
```

**Observation**:
Be patient: **wait about 1 minute** (the allocation takes a little while to reach the limit). You will see the Pod status change from `Running` to `OOMKilled`, then `CrashLoopBackOff` as it restarts and dies again. Confirm the reason:

```bash
kubectl describe pod -l app=memory-stress-test
```

Look for `Last State: Terminated`, `Reason: OOMKilled`, `Exit Code: 137` in the output.

### Why?

The container tried to allocate more than `100Mi`. Kubernetes (via cgroups) said "NO", and the kernel terminated the process.

This is a **good thing**: it protects the *Node* and other *Pods* from a memory leak taking down the whole server.

---

## 3. Quality of Service (QoS) Classes

Based on requests and limits, Kubernetes puts every Pod in one of three classes. When a node runs out of memory, the class decides who is evicted first:

| Class | Rule | Evicted |
|---|---|---|
| `Guaranteed` | every container has requests **equal** to limits (CPU and memory) | last |
| `Burstable` | at least one request or limit is set, but not `Guaranteed` | in the middle |
| `BestEffort` | no requests and no limits at all | first |

Check the class of each Pod:

```bash
kubectl get pod -l app=cpu-stress-test -o jsonpath='{.items[0].status.qosClass}'
kubectl get pod -l app=log-service -o jsonpath='{.items[0].status.qosClass}'
```

`cpu-stress-test` has requests lower than its limits, so it is `Burstable`. Our `log-service` declares nothing, so it is `BestEffort`: the first to go on a crowded node. (We will leave it that way in this course to keep the manifests short. Do not do it in production.)

### A debate: requests without CPU limits

A common (and contested) practice is to set CPU **requests** but **no CPU limits**. The argument: a CPU limit throttles your Pod even when the node has idle cores, while a request already guarantees you a fair share under contention. The counter-argument: without limits, a noisy neighbour can use all the spare CPU and make latency unpredictable, and your tests will not show what happens under load. For **memory**, everyone agrees: set a limit, because memory cannot be taken back without killing the process. Discuss with your neighbour what you would pick for a latency-sensitive API.

---

## Cleanup

Delete the stress tests so they don't eat your laptop's battery:

```bash
kubectl delete -f k8s/day-2/prime-numbers.yaml
kubectl delete -f k8s/day-2/memory-grabber.yaml
```

---

✅ **Checkpoint**: the stress tests are gone, and the Pods you left behind are healthy:

```bash
kubectl get pods
```

```text
NAME                          READY   STATUS    RESTARTS   AGE
log-service-55479d5d85-96bb5  1/1     Running   0          12m
log-service-55479d5d85-jl8np  1/1     Running   0          12m
log-service-55479d5d85-r52rm  1/1     Running   0          12m
```

# Step 8 – Scheduling: Where does my Pod go?

> Background: [the scheduler and node affinity](./concepts.md#the-scheduler-and-node-affinity), [taints and tolerations](./concepts.md#taints-and-tolerations), [Pod anti-affinity](./concepts.md#pod-anti-affinity-and-the-rolling-update-deadlock), [topology spread constraints](./concepts.md#topology-spread-constraints).

![Scheduling](/img/day-2/08-scheduling-01.jpg)
---
![Taints & Tolerations](/img/day-2/08-scheduling-02.jpg)
---
![Using Taints & Tolerations](/img/day-2/08-scheduling-03.jpg)
---
![Example use cases for Taints](/img/day-2/08-scheduling-04.jpg)
---
![Example use cases for Taints](/img/day-2/08-scheduling-05.jpg)
---
![Affinity & Anti-affinity](/img/day-2/08-scheduling-06.jpg)
---

## Concept

By default, the Kubernetes Scheduler places Pods on any available node that has enough resources.
However, often we want more control:

1.  **Node Affinity**: "I *love* this node" (e.g., has GPU, high CPU).
2.  **Taints & Tolerations**: "This node *hates* you" (e.g., reserved for admin, or maintenance mode).
3.  **Pod Affinity/Anti-Affinity**: "I want to be close to/far from *that* Pod" (e.g., HA spreading).

---

## 0. Preparation: Clean Slate

Let's clean up our cluster to see things clearly.

```bash
# Delete existing deployments
kubectl delete deployment --all
kubectl delete pod --all
```

Now, let's identify our nodes and give them "personalities".

```bash
kubectl get nodes
```

Label `k3d-day2-agent-1` as a "high performance" node:

```bash
kubectl label node k3d-day2-agent-1 hardware=high-cpu
```

Verify labels:
```bash
kubectl get nodes --show-labels
```

---

## 1. Node Affinity (Attraction)

We want our `prime-numbers` generator (from Step 5) to run **only** on the `high-cpu` node.

The manifest `k8s/day-2/prime-numbers-affinity.yaml` is the Step 5 Deployment plus an affinity block. This is the new part:

```yaml
      affinity:
        nodeAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
            nodeSelectorTerms:
            - matchExpressions:
              - key: hardware
                operator: In
                values:
                - high-cpu
      containers:
```

Apply it:

```bash
kubectl apply -f k8s/day-2/prime-numbers-affinity.yaml
```

Check where it landed:

```bash
kubectl get pods -o wide
```

Matched? It should be on `k3d-day2-agent-1`.

**Experiment**: Delete the pod (`kubectl delete pod ...`). Watch it respawn. It will *always* go to `k3d-day2-agent-1`.
**Experiment**: Label `k3d-day2-agent-0` with `hardware=high-cpu` too. Now it can go to either (delete the Pod a few times to see). Remove the extra label before moving on: `kubectl label node k3d-day2-agent-0 hardware-`.

---

## 2. Taints & Tolerations (Repulsion)

Now let's say `k3d-day2-agent-1` is TOO powerful. We want to **reserve** it for special tasks only. We don't want regular junk running there.

**Taint the node**:

```bash
kubectl taint node k3d-day2-agent-1 reserved=true:NoSchedule
```

Now, deploy a "regular" app, like our `log-service` (the v3 manifest from Step 7):

```bash
kubectl apply -f k8s/day-2/log-service-v3.yaml
kubectl scale deployment log-service --replicas=5
```

Check distribution:

```bash
kubectl get pods -o wide -l app=log-service
```

**Observation**: None of them should be on `k3d-day2-agent-1`. The taint repelled them. (The `prime-numbers` Pod that was already there is still running: `NoSchedule` only affects *new* placements. `NoExecute` would evict it.)

---

## 3. Pod Anti-Affinity (Social Distancing)

For High Availability (HA), we want the replicas of `log-service` to run on **different nodes**. If one node dies, we don't want to lose all replicas!

The manifest `k8s/day-2/log-service-antiaffinity.yaml` is the Step 7 Deployment with an anti-affinity rule (2 replicas to start with). This is the new part:

```yaml
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
          - labelSelector:
              matchExpressions:
              - key: app
                operator: In
                values:
                - log-service
            topologyKey: "kubernetes.io/hostname"
      containers:
```

It says: "do not schedule me on a node (`topologyKey: kubernetes.io/hostname`) that already runs a Pod labelled `app=log-service`".

A required anti-affinity rule also blocks a *rolling update* (the old Pods count as neighbours), so start from a clean Deployment:

```bash
kubectl delete deployment log-service
kubectl apply -f k8s/day-2/log-service-antiaffinity.yaml
kubectl rollout status deployment/log-service
kubectl get pods -o wide -l app=log-service
```

Two replicas, two different nodes. Now scale to 3, but first:

### Predict, then observe

Our cluster has **3 nodes**, and we ask for **3 replicas** that must each be on a different node. Before you run the next command, write down (or tell your neighbour):

* How many Pods will be `Running`?
* On which nodes?
* Is anything going to go wrong? Remember the taint from section 2.

```bash
kubectl scale deployment log-service --replicas=3
kubectl get pods -o wide -l app=log-service
```

**Observation**: 2 `Running` (on `k3d-day2-server-0` and `k3d-day2-agent-0`) and **1 `Pending`**. The third replica hates the first two (anti-affinity), and the only node left, `k3d-day2-agent-1`, hates it (taint). Read the scheduler's own explanation:

```bash
kubectl describe pod -l app=log-service | grep -A1 FailedScheduling
```

```text
Warning  FailedScheduling  ...  0/3 nodes are available: 1 node(s) had untolerated taint(s), 2 node(s) didn't match pod anti-affinity rules. ...
```

This is a perfect demonstration of **Scheduling Constraints Collision**.

### Exercise (5 minutes): give the Pod a ticket

Make the third replica schedulable by adding a **toleration** for the taint to the Deployment's Pod template:

```yaml
      tolerations:
      - key: "reserved"
        operator: "Equal"
        value: "true"
        effect: "NoSchedule"
```

Hints:

* The field belongs under `spec.template.spec`, next to `affinity`.
* Do not edit the YAML files of the previous steps. Use `kubectl edit deployment log-service` or the patch below.
* With a required anti-affinity rule, a rolling update cannot make progress when every node is taken. Scale to 0 first, then back to 3.

```bash
kubectl scale deployment log-service --replicas=0
kubectl patch deployment log-service --type merge -p '{"spec":{"template":{"spec":{"tolerations":[{"key":"reserved","operator":"Equal","value":"true","effect":"NoSchedule"}]}}}}'
kubectl scale deployment log-service --replicas=3
kubectl get pods -o wide -l app=log-service
```

**Expected**: 3 Pods `Running`, one per node, including `k3d-day2-agent-1`. A toleration only *allows* the Pod on the tainted node; it does not attract it there.

> **Beyond the course**: anti-affinity is a hard rule. For "spread as evenly as possible, but never leave a Pod Pending", Kubernetes also offers `topologySpreadConstraints`, which spreads replicas across nodes or zones with a tolerated skew.

---

## Cleanup

Complete the cleanup so the cluster is back to normal:

```bash
# Delete the Deployments (this also removes the Pending replica)
kubectl delete deployment log-service cpu-stress-test

# Remove the taint (note the minus sign "-" at the end)
kubectl taint node k3d-day2-agent-1 reserved-

# Remove the label
kubectl label node k3d-day2-agent-1 hardware-
```

✅ **Checkpoint**: no taint, no `hardware` label, and no Deployments left:

```bash
kubectl describe node k3d-day2-agent-1 | grep Taints
kubectl get nodes --show-labels | grep -c hardware
kubectl get deployments
```

```text
Taints:             <none>
0
No resources found in default namespace.
```

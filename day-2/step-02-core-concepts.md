# Step 2 – Pods, Deployments, and Services (Revisited)

> Background: [Pods](../day-1/concepts.md#pods), [Deployments and ReplicaSets](../day-1/concepts.md#deployments-and-replicasets) and [Services and EndpointSlices](../day-1/concepts.md#services-and-endpointslices) (Day 1).

## Concept

You already used these objects. Now we make their roles explicit:

* **Pod**

  * the smallest execution unit
  * one or more containers
  * ephemeral by design

* **Deployment**

  * describes the desired state
  * manages Pods over time
  * enables self-healing and rolling updates

* **Service**

  * stable network abstraction
  * decouples clients from Pods

Key idea:

> You almost never manage Pods directly.

---

## Hands-on: Inspecting Resources

Inspect existing resources:

```bash
kubectl get pods
kubectl get deployments
kubectl get services
```

Describe the Deployment to see its configuration:

```bash
kubectl describe deployment log-service
```

Ask yourself:

* Which field controls the number of Pods?
* Which labels link Pods to the Service?
* What is the current image version?

You can also ask which Pods the Service currently sends traffic to. This is stored in an **EndpointSlice**:

```bash
kubectl get endpointslices -l kubernetes.io/service-name=log-service
```

(The older `kubectl get endpoints` still works, but the Endpoints API is deprecated in favour of EndpointSlices.)

---

## Hands-on: Observing Workloads

To check if your application is actually working, `kubectl get` is not enough.

**1. Logs**

See what the application is printing to stdout:

```bash
kubectl logs -l app=log-service
```
*(Note: `-l` selects pods by label, which is easier than typing random pod names)*

**2. Resource Usage**

See how much CPU and RAM your pods are using:

```bash
kubectl top pods
```
*(Note: precise values require `metrics-server`. K3d usually has it enabled, but if the command fails, it might take a minute to start).*

---

## Hands-on: Live Configuration Changes

Kubernetes allows you to change things without deleting them.

**1. Scaling**

Imperatively scale the deployment:

```bash
kubectl scale deployment log-service --replicas=5
```

Watch it happen:

```bash
kubectl get pods -w
```

**2. Editing Live**

You can edit the API object directly in your editor:

```bash
kubectl edit deployment log-service
```

Change the `replicas` field from 5 to 3. (You could also add an environment variable.)
Upon save, Kubernetes will apply the change immediately.

> **Warning**: `kubectl edit` is great for debugging but **terrible for stability**.
> Changes made here are not tracked in git. Always prefer updating your YAML files and running `kubectl apply`.

---

✅ **Checkpoint**: after scaling back to 3 replicas, this command shows `3/3`:

```bash
kubectl get deployment log-service
```

```text
NAME          READY   UP-TO-DATE   AVAILABLE   AGE
log-service   3/3     3            3           2m
```

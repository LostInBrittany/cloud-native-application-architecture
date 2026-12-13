# Step 3 – Namespaces: Logical Isolation

> Background: [namespaces](./concepts.md#namespaces) and [servicelb and host-port clashes](./concepts.md#servicelb-and-host-port-clashes).

## Concept

Namespaces allow you to:

* group related resources
* isolate environments (e.g., `dev`, `staging`, `prod`)
* avoid **naming collisions**

They are **not** security boundaries by default (workloads in one namespace can usually talk to another unless NetworkPolicies are used), but they are excellent **management boundaries**.

---

## 1. Creating Isolated Environments

Imagine we want to deploy our `log-service` in two environments: **Development** and **Production**.
We want to use the **exact same name** (`log-service`) for both, so our tooling doesn't get confused.

Create the namespaces:

```bash
kubectl create namespace dev
kubectl create namespace prod
```

List them:

```bash
kubectl get namespaces
```

---

## 2. Deploying to Multiple Namespaces

We can use the **exact same manifest** `k8s/day-2/log-service.yaml` for both environments.
We just tell `kubectl` which "bucket" to put it in.

Deploy to `dev`:

```bash
kubectl apply -n dev -f k8s/day-2/log-service.yaml
```

Deploy to `prod`:

```bash
kubectl apply -n prod -f k8s/day-2/log-service.yaml
```

---

## 3. Verifying Isolation

Let's check `dev`:

```bash
kubectl get all -n dev
```

And `prod`:

```bash
kubectl get all -n prod
```

Observe that:
1. Both namespaces have a Service named `log-service`.
2. Both have a Deployment named `log-service`.
3. They are completely independent objects.

### Why is `EXTERNAL-IP` `<pending>`?

Look at the Services of the three environments:

```bash
kubectl get svc -A | grep log-service
```

```text
default   log-service   LoadBalancer   10.43.136.229   172.19.0.3,172.19.0.4,172.19.0.5   8080:32704/TCP   58s
dev       log-service   LoadBalancer   10.43.244.36    <pending>                          8080:32097/TCP   26s
prod      log-service   LoadBalancer   10.43.245.231   <pending>                          8080:31317/TCP   26s
```

The `default` one (from Step 1) got an external IP. The `dev` and `prod` ones are stuck on `<pending>`. Nothing is broken in the namespaces: this is a lesson about **shared resources**.

The k3s `servicelb` controller implements a `LoadBalancer` Service by starting one small `svclb` Pod on each node, which listens on the **host port** 8080 of that node. Only one Pod per node can own host port 8080, and the `default` Service already took it. Namespaces isolate *names*, not *node resources* such as host ports. See it for yourself:

```bash
kubectl get pods -n kube-system -l svccontroller.k3s.cattle.io/svcname
```

```text
NAME                               READY   STATUS    RESTARTS   AGE
svclb-log-service-63ab73d9-7brrb   1/1     Running   0          58s
svclb-log-service-63ab73d9-cx969   1/1     Running   0          58s
svclb-log-service-63ab73d9-vwfm7   1/1     Running   0          58s
svclb-log-service-869a4df3-9prwb   0/1     Pending   0          25s
svclb-log-service-869a4df3-9xf5k   0/1     Pending   0          25s
svclb-log-service-869a4df3-j649p   0/1     Pending   0          25s
svclb-log-service-bb9a5589-bbxcp   0/1     Pending   0          25s
...
```

The `Pending` ones belong to `dev` and `prod`. Describe one to read the scheduler's reason (`didn't have free ports for the requested pod ports`):

```bash
kubectl describe pod -n kube-system <a-pending-svclb-pod>
```

The Pods of `dev` and `prod` are healthy and `Running`; only the external entry point is blocked. Inside the cluster they are reachable under their own names (for example `log-service.dev` from another Pod). In a real cloud, each `LoadBalancer` Service would get its own cloud load balancer and its own IP, and there would be no clash.

### What happens if you forget `-n`?

```bash
kubectl get pods
```

This lists resources in the `default` namespace. You won't see your new pods here!
Context matters.

---

## 4. Cleanup

We can delete a namespace, and **everything inside it** will be deleted.

```bash
kubectl delete namespace dev
kubectl delete namespace prod
```

(This might take a few seconds as Kubernetes terminates the resources).

---

✅ **Checkpoint**: both namespaces are gone, and only the `default` Service remains:

```bash
kubectl get svc -A | grep log-service
```

```text
default   log-service   LoadBalancer   10.43.136.229   172.19.0.3,172.19.0.4,172.19.0.5   8080:32704/TCP   6m
```

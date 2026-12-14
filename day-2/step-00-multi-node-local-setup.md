# Step 0 – From One Node to Three

> Background: [nodes and the control plane](./concepts.md#nodes-and-the-control-plane), [servicelb and host-port clashes](./concepts.md#servicelb-and-host-port-clashes).

Many Kubernetes features only make sense when:

- there is more than one node
- the scheduler has real choices to make

Your Day 1 cluster has a single node. For Day 2, we replace it with a cluster that has **three nodes**.

---

## Why We Are Doing This

A single-node cluster is sufficient for:

- basic deployments
- Services
- self-healing demonstrations

It is **not sufficient** to meaningfully explore:

- resource requests and limits
- scheduling decisions
- taints and tolerations
- affinity and anti-affinity rules

To observe these mechanisms, Kubernetes needs **options**.

---

## 1. Delete the Day 1 Cluster

Each day of the course deletes the previous cluster and creates its own. The Day 1 cluster also holds port `8080` on your laptop, so it has to go before we create the new one:

```bash
k3d cluster delete day1
```

---

## 2. Create the Day 2 Cluster

We want a cluster named `day2` with:

* 1 server node (the control plane)
* 2 agent nodes (the workers)

```bash
k3d cluster create day2 --image rancher/k3s:v1.37.3-k3s1 --agents 2 -p "8080:8080@loadbalancer"
```

* `--image rancher/k3s:v1.37.3-k3s1`: pins the Kubernetes version, so everyone runs the same thing.
* `--agents 2`: spawns two worker nodes.
* `-p "8080:8080@loadbalancer"`: maps port 8080 on your laptop to port 8080 on the cluster load balancer, so a Service of type `LoadBalancer` on port 8080 is reachable at `http://localhost:8080`.

⏳ This takes well under a minute once the k3s image is on your laptop.

> **Clusters are disposable.** We just deleted a cluster and recreated a bigger one in about 20 seconds. That is the point of local clusters (and, later, of cloud clusters managed as code): when something is badly broken, you do not repair it, you delete it and start again. We will do this at the start of every day.

### If the create command fails

The most common cause is that **port 8080 is already in use** (another program, or a cluster from earlier). Find what is using it:

* macOS / Linux: `lsof -i :8080`
* Windows: `netstat -ano | findstr :8080`

Stop that program, or delete the old cluster (`k3d cluster list`, then `k3d cluster delete <name>`), and run the create command again.

---

## 3. Verify the Nodes

```bash
kubectl get nodes
```

You should see 3 nodes, all `Ready`:

```text
NAME                STATUS   ROLES           AGE   VERSION
k3d-day2-agent-0    Ready    <none>          15s   v1.37.3+k3s1
k3d-day2-agent-1    Ready    <none>          15s   v1.37.3+k3s1
k3d-day2-server-0   Ready    control-plane   25s   v1.37.3+k3s1
```

✅ **Checkpoint**: You have a multi-node cluster running!

---

## 4. Get the Images Into the Cluster

Day 1 images are not in the new cluster: every cluster has its own image store, and it starts empty. Make sure the Day 1 images exist on your laptop, then import the one we need right now:

```bash
docker image ls echo-service:dev
```

If that shows nothing, rebuild it: `docker build -t echo-service:dev services/day-1/echo-service`.

```bash
k3d image import echo-service:dev -c day2
```

> **Catch-up shortcut.** If you fall behind (or need to rebuild everything after a cluster reset), two scripts do it for you: `scripts/build-all.sh` builds every image of the course with the tags used in the docs, and `scripts/import-day.sh 2 day2` imports all the Day 2 images into the `day2` cluster in one go. (Day 2 otherwise builds its own images step by step, in steps 1, 5, 6 and 7, each with its own `docker build` and `k3d image import`; Day 3 relies on `scripts/build-all.sh`, which you ran at home in Day 1 Step 0.)

---

## What This Enables Today

With this cluster, you will be able to:

* see Pods scheduled on different nodes
* observe how resource requests affect placement
* apply taints to nodes and watch Pods avoid them
* use affinity and anti-affinity rules meaningfully

From now on, when Kubernetes makes a decision, you can **see why**.

---

## Important Note About Local Clusters

This is still a **local learning environment**:

* nodes are containers, not real machines
* networking and storage are simplified
* performance characteristics are not realistic

That's fine.

What matters is:

* **behavior**
* **intent**
* **constraints**

---

## 5. Verify LoadBalancer Support (Default)

k3s comes with a built-in load balancer called `servicelb`. This means `type: LoadBalancer` works "out of the box".

Let's use our **echo-service** from Day 1 to prove it.

1.  **Deploy** (the manifest listens on port 8080):

    ```bash
    kubectl apply -f k8s/day-2/echo-service.yaml
    ```

2.  **Watch it get an IP**:

    ```bash
    kubectl get svc echo-service -w
    ```

    You should see an `EXTERNAL-IP` appear (one IP per node). Press `Ctrl+C` to stop watching.

    ```text
    NAME           TYPE           CLUSTER-IP     EXTERNAL-IP                        PORT(S)          AGE
    echo-service   LoadBalancer   10.43.x.x      172.19.0.3,172.19.0.4,172.19.0.5   8080:32013/TCP   15s
    ```

    **Success!** The built-in controller assigned an IP.

3.  **Access the Service**:

    Because we mapped port 8080 when creating the cluster, you can access the service directly:

    ```bash
    curl localhost:8080/info
    ```

    You should see the JSON response from the service.

4.  **Cleanup**:

    ```bash
    kubectl delete -f k8s/day-2/echo-service.yaml
    ```

---

## Final Checkpoint

Before continuing, ensure:

1.  `kubectl get nodes` shows 3 nodes (`server-0`, `agent-0`, `agent-1`).
2.  `curl localhost:8080/info` answered while echo-service was deployed.

And explain:

* how many nodes exist
* where a Pod would run if you deployed one now
* why Kubernetes would make that choice

# Step 2 – Deploying `echo-service` to Kubernetes

## Objectives

In this step, you will:

* Run the **exact same container image** as a Kubernetes workload
* Understand the role of:

  * **Pods** (where containers run)
  * **Deployments** (desired state + self-healing)
  * **Services** (stable networking)
* Learn the basic workflow to **inspect and debug** a Kubernetes deployment

We still keep the system simple: one service, one replica, no database.

---

## What We Are Doing

> Background: [Desired state and the reconciliation loop](./concepts.md#desired-state-and-the-reconciliation-loop), [Pods](./concepts.md#pods), [Deployments and ReplicaSets](./concepts.md#deployments-and-replicasets), [Labels and selectors](./concepts.md#labels-and-selectors), [Services and EndpointSlices](./concepts.md#services-and-endpointslices)

So far, you ran `echo-service` with `docker run`.

Now we run it **inside Kubernetes**. The application does not change – only the execution environment changes.

Important mental model:

* You do **not** manage containers directly anymore
* You declare what you want
* Kubernetes continuously tries to make reality match your **desired state**

---

## Step 2.1 – Ensure the Image Is Available to the Cluster

> Background: [Getting local images into the cluster](./concepts.md#getting-local-images-into-the-cluster)

With `k3d`, Kubernetes runs inside Docker containers.
Your cluster will **not automatically see images** you built locally unless you:

* push them to a registry, or
* import them into the cluster

For Day 1, we use the simplest option: **import the image into the cluster**.

Make sure you built the image in Step 1 (from `services/day-1/echo-service`, or from the repo root):

```bash
docker images | head
```

You should see `echo-service:dev`.

Import the image into the `day1` cluster:

```bash
k3d image import echo-service:dev -c day1
```

If you rebuild an image after creating the cluster, you must do **two** things (k3d does not auto-sync local builds):

```bash
k3d image import echo-service:dev -c day1
kubectl rollout restart deployment/echo-service
```

The manifest uses `imagePullPolicy: IfNotPresent`: a node that already has an image called `echo-service:dev` will not look for a newer one. Importing puts the new image on the node, and the rollout restart creates new Pods that start from it.

✅ Checkpoint: the import command completes without errors.

---

## Step 2.2 – Inspect and Apply the Kubernetes Manifest

> Background: [Anatomy of a manifest: declarative vs imperative](./concepts.md#anatomy-of-a-manifest-declarative-vs-imperative)

We provide a Kubernetes manifest for Day 1: `k8s/day-1/echo-service.yaml`. **Read it before applying it.** It contains two objects.

The **Deployment** (desired state: which image, how many replicas, which configuration):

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
          image: echo-service:dev
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_NAME
              value: "echo-service"
            - name: APP_VERSION
              value: "dev"
            - name: FEATURE_FLAG_X
              value: "off"
```

The **Service** (a stable network entry point for the Pods selected by `app: echo-service`):

```yaml
apiVersion: v1
kind: Service
metadata:
  name: echo-service
  labels:
    app: echo-service
spec:
  type: LoadBalancer
  selector:
    app: echo-service
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

Note `type: LoadBalancer`. On a cloud provider this asks for a real load balancer. In `k3d`, k3s provides one for you, and it is connected to the `8080:8080@loadbalancer` mapping you chose when creating the cluster. We will use it in a moment.

Go back to the repository root (`cd ../../..` if you are still in `services/day-1/echo-service`):

```bash
kubectl apply -f k8s/day-1/echo-service.yaml
```

---

## Step 2.3 – Verify That It’s Running

> Background: [Pod status, events and kubectl describe](./concepts.md#pod-status-events-and-kubectl-describe)

Check Pods:

```bash
kubectl get pods
```

You should see something like:

* `echo-service-...` in `Running`

If it’s not running, check what is happening:

```bash
kubectl describe pod <pod-name>
```

Check Deployments:

```bash
kubectl get deployments
```

Check Services:

```bash
kubectl get services
```

✅ Checkpoint: you have:

* 1 Deployment
* 1 Pod running
* 1 Service created

```bash
kubectl get all -l app=echo-service
```

---

## Step 2.4 – Access the Service

> Background: [ClusterIP, NodePort and LoadBalancer, and host ports](./concepts.md#clusterip-nodeport-and-loadbalancer-and-host-ports)

Inside Kubernetes, Pods and Services are reachable **inside the cluster network**.
To reach one from your laptop, you need to expose it. Because `echo-service` is a `LoadBalancer` Service and the cluster was created with `-p "8080:8080@loadbalancer"`, it is already available on your machine.

Check the Service:

```bash
kubectl get service echo-service
```

`EXTERNAL-IP` shows an address (not `<pending>`) once k3s has set up the load balancer. This can take a few seconds.

Now test:

```bash
curl http://localhost:8080/healthz
curl http://localhost:8080/info
curl http://localhost:8080/config
curl -X POST http://localhost:8080/echo \
  -H "Content-Type: application/json" \
  -d '{"hello":"kubernetes"}'
```

The path of a request is: your laptop (`localhost:8080`) → the k3d load balancer container → the Service → the Pod.

> **Aside – `kubectl port-forward` also exists.** It tunnels your terminal to **one** Pod or Service (`kubectl port-forward service/echo-service 8081:8080`). It is handy for quick debugging, but it pins to a single Pod and stops when that Pod dies, so we do not use it in this course.

### What to observe

Run `/info`.

You should see:

* a hostname that looks like a Pod name
* runtime values that come from inside the cluster

This is your first “distributed system feeling”:

> You are no longer interacting with “your machine”, but with a managed runtime.

✅ Checkpoint: you can call `/info` and `/echo` through `localhost:8080`.

---

## Step 2.5 – Debug Like an Engineer

> Background: [Ephemeral filesystem and logs on stdout](./concepts.md#ephemeral-filesystem-and-logs-on-stdout)

### View logs

```bash
kubectl logs deployment/echo-service
```

or, to follow logs:

```bash
kubectl logs -f deployment/echo-service
```

Logs should include the startup message from the service.

### Exec into the running container (optional)

Find the pod name:

```bash
kubectl get pods
```

Then:

```bash
kubectl exec -it <pod-name> -- sh
```

Inside the container, you can explore (this is mostly for learning/debugging):

```sh
env | sort
ls -la
exit
```

Important warning:

> You can inspect containers, but you should **not rely** on manual changes inside them.
> Any change here is ephemeral and will be lost.

---

## Step 2.6 – Prove Self-Healing (The “Aha” Moment)

Kubernetes keeps the Deployment running.
Let’s test that.

Delete the running Pod:

```bash
kubectl delete pod -l app=echo-service
```

Immediately check Pods:

```bash
kubectl get pods -w
```

What you should see:

* the old Pod disappears
* a new Pod is created automatically

Now re-run `/info`: the hostname is different, and the request still succeeded.

This demonstrates the most important Kubernetes idea:

> You manage **desired state**.
> Kubernetes manages **actual state**.

✅ Checkpoint: you successfully deleted a Pod and Kubernetes recreated it.

---

## Things to Pay Attention To

* **Pods are disposable**: Kubernetes will replace them without asking
* **You should not depend on Pod identity**

  * hostnames change
  * IP addresses change
* **The container filesystem is ephemeral**
* **Logs go to stdout/stderr**

  * you retrieve them with `kubectl logs`
* **Images are immutable**

  * if you change code, you must rebuild the image and import it into the cluster and restart the Deployment

If this feels uncomfortable, that’s expected.
Cloud native systems are opinionated – and they force better habits.

---

## End of Step Checkpoint

Before moving on, make sure you can explain:

* Why Kubernetes needs a **Deployment** (not just “run a container”)
* Why a **Service** exists (stable networking)
* What happens when a Pod is deleted
* Why `k3d image import` is needed in a local cluster workflow

---




### Optional Explorations (Time Permitting)

These steps are **optional** and meant for exploration and discussion.
If you are short on time, skip them without regret.

---

### Optional Step A – Scaling the Application (Replicas)

> Background: [Horizontal scaling and statelessness](./concepts.md#horizontal-scaling-and-statelessness)

#### Goal

Observe what happens when the **same application** runs multiple times at once.

This reinforces:

* statelessness
* horizontal scalability
* ephemerality of instances

---

#### Step A.1 – Increase the Number of Replicas

Scale the Deployment to 3 replicas:

```bash
kubectl scale deployment echo-service --replicas=3
```

Watch what happens:

```bash
kubectl get pods -w
```

You should see:

* new Pods being created
* all Pods eventually reaching `Running`

---

#### Step A.2 – Call the Service Repeatedly

Wait until all 3 Pods are `Running`, then call `/info` ten times through the load balancer:

```bash
for i in $(seq 10); do curl -s localhost:8080/info; echo; done
```

#### What to Observe

Look at:

* `hostname`
* `pid`

You should notice:

* different hostnames across requests
* the service responding from **different Pods**

(Each request is a new connection, so the Service spreads them over the Pods. The distribution is not a strict round-robin, so a Pod may answer twice in a row.)

To see only the hostnames:

```bash
for i in $(seq 10); do curl -s localhost:8080/info | grep -o '"hostname":"[^"]*"'; done
```

You can also run the same test **from inside the cluster**, with a temporary Pod that calls the Service by its DNS name:

```bash
kubectl run curl --rm -it --image=curlimages/curl:8.24.0 --restart=Never -- \
  sh -c 'sleep 3; for i in $(seq 10); do curl -s echo-service:8080/info; echo; done'
```

(The `sleep 3` gives `kubectl` time to attach to the Pod before the output starts.)

This is your first concrete experience of **horizontal scaling**.

---

#### Discussion Prompt

Ask yourself:

* Why does this work without changing the code?
* What would break if the application stored state in memory?
* Why is this different from running 3 processes on the same machine?

---

### Optional Step B – Load Balancing Inside Kubernetes

> Background: [Connection-level load balancing](./concepts.md#connection-level-load-balancing)

#### Goal

Understand **where load balancing actually happens**.

Many people assume Kubernetes uses a “big load balancer”.
That’s not exactly true.

---

#### Step B.1 – Inspect the Service

Describe the Service:

```bash
kubectl describe service echo-service
```

Look at:

* the selector
* the list of endpoints

Then list the EndpointSlices of the Service (the object that tracks which Pods are behind it):

```bash
kubectl get endpointslices -l kubernetes.io/service-name=echo-service
```

Show the details, including one address per Pod:

```bash
kubectl get endpointslices -l kubernetes.io/service-name=echo-service -o yaml
```

You should see:

* multiple IP addresses
* one per Pod

> The older `Endpoints` API (`kubectl get endpoints`) is deprecated. EndpointSlices replace it.

---

#### Step B.2 – How Requests Are Distributed

When you access the service:

* requests go to the **Service IP**
* Kubernetes forwards them to **any matching Pod**

Important idea:

> Kubernetes load balancing is **simple and stateless** by default.

There is:

* no session affinity (unless configured)
* no application-level awareness

---

#### Optional Experiment (Advanced Curiosity)

In one terminal, follow logs:

```bash
kubectl logs -f -l app=echo-service --prefix
```

In another terminal, repeatedly call:

```bash
for i in $(seq 20); do curl -s localhost:8080/info > /dev/null; sleep 0.5; done
```

Watch how:

* requests appear in logs from different Pods

(`kubectl logs -f deployment/echo-service` would follow only one Pod, hence the label selector. `--prefix` shows which Pod wrote each line.)

---

### Optional Step C – Killing Pods While Serving Traffic

#### Goal

Demonstrate resilience **without special tooling**.

---

#### Step C.1 – Delete a Pod While Making Requests

Make sure you still have 3 replicas (Optional Step A). In one terminal, keep sending requests and print only the HTTP status code:

```bash
for i in $(seq 60); do curl -s -o /dev/null -w "%{http_code}\n" localhost:8080/info; sleep 0.5; done
```

In another terminal, list the Pods and delete one:

```bash
kubectl get pods
kubectl delete pod <pod-name>
```

#### What to Observe

* Requests continue to succeed (`200`)
* A new Pod is created automatically
* The Service stops routing to the deleted Pod and keeps routing to the others

(With only one replica, you would see a short gap while the replacement starts. That is the argument for running several replicas.)

This demonstrates:

* self-healing
* decoupling between clients and instances

---

### Key Takeaways from Optional Steps

These experiments demonstrate that:

* Applications must be **stateless**
* Instances are **replaceable**
* Scaling does not require code changes
* Load balancing is **infrastructure-driven**
* Kubernetes enforces cloud native assumptions

If any of these points feel surprising, that’s a good sign.

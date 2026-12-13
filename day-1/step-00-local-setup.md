# Local Environment Setup (Important)

Before moving forward, we must ensure that **everyone has a working local environment**.
All the following steps are prerequisites for the rest of the module.

⚠️ **Do not skip this section.**
Small issues here will become major blockers later.

---

## 1. Container Runtime

You need a **working container runtime**.

Supported options:

* **Docker Desktop** (recommended on macOS / Windows)
* **Docker Engine** (Linux)
* **Podman** (advanced users only)

### Verify installation

Run:

```bash
docker version
```

You should see:

* a client version
* a server version

If Docker is installed but **not running**, start it now.

If this command fails:

* fix it **before continuing**
* ask for help if needed

---

## 2. `kubectl` (Kubernetes CLI)

`kubectl` is the command-line tool used to interact with Kubernetes clusters.

### Verify installation

```bash
kubectl version --client
```

Expected result:

* a client version is displayed
* no error message

If `kubectl` is missing, install it using the **official Kubernetes documentation**:

👉 [https://kubernetes.io/docs/tasks/tools/](https://kubernetes.io/docs/tasks/tools/)

> Do **not** install Kubernetes itself manually.
> We will use `k3d` to create and manage the cluster.

---

## 3. `k3d` (k3s in Docker)

> Background: [k3s, k3d and real clusters](./concepts.md#k3s-k3d-and-real-clusters)

We use **k3d** to run Kubernetes locally inside Docker containers. It wraps **k3s**, a lightweight, CNCF-certified Kubernetes distribution.

Why `k3d`:

* fast: a cluster is ready in under a minute
* disposable: create it, break it, delete it, start again
* a built-in `LoadBalancer`: Services are reachable from your laptop straight from your browser or `curl`
* the same on macOS, Linux and Windows (WSL2)
* certified Kubernetes (k3s passes the CNCF conformance tests)

### Install

**macOS** (Homebrew):

```bash
brew install k3d
```

**Linux** (pinned install script):

```bash
curl -s https://raw.githubusercontent.com/k3d-io/k3d/main/install.sh | TAG=v5.9.0 bash
```

**Windows**: run everything **inside WSL2** (Ubuntu) with Docker Desktop's WSL integration enabled. In WSL2, use the Linux command above. If you prefer a native install, either of these works from PowerShell:

```powershell
choco install k3d
winget install k3d
```

### Verify installation

```bash
k3d version
```

Expected result: `k3d version v5.9.0` (or a close v5 release).

---

## 4. Machine Requirements

The whole course runs on a local cluster, so your laptop matters:

* **8 GB of RAM minimum** on the laptop
* **Docker must be allowed to use at least 6 GB** (Docker Desktop: Settings → Resources → Memory; on Windows, the WSL2 limit in `.wslconfig`)
* about 10 GB of free disk space for images

Day 1 is light. Later days run more pods (and, on Day 3, an observability stack), so fix the memory setting now.

Measured peak memory used by the k3d containers (`docker stats --no-stream`, Apple Silicon, k3s v1.37.3):

* Day 1, with echo-service (3 replicas), service-a and service-b (3 replicas): **about 1.4 GB** (server about 1.36 GB, load balancer about 45 MB).
* Day 3, with the full observability stack (Loki, Fluent Bit, Grafana, Prometheus, Tempo) and the instrumented services running: **about 4 GB** (server about 1.5 GB, each agent 1.1 to 1.3 GB).
* The other days are measured in the final dry run.

---

## 5. Pre-pull the Images (Do This at Home)

Classroom networks are slow, and Docker Hub rate-limits anonymous pulls. **Before the first session**, from the root of the repository, run:

```bash
./scripts/prepull.sh
```

It downloads every third-party image used during the course (base images, k3s, curl, nginx, and so on) into your local Docker. If it is already done, class starts faster for everyone.

---

## 6. Creating the Local Kubernetes Cluster

Each student will run **their own local Kubernetes cluster**.

Create it:

```bash
k3d cluster create day1 --image rancher/k3s:v1.37.3-k3s1 -p "8080:8080@loadbalancer"
```

What this does:

* creates a single-node cluster named `day1`
* **pins the Kubernetes version** (k3s v1.37.3) so everyone runs the same thing
* maps port `8080` of your laptop to port `8080` of the cluster's load balancer: any Kubernetes Service of type `LoadBalancer` on port 8080 will be reachable at `http://localhost:8080`

⏳ This may take a minute (longer the first time, while the k3s image downloads).

Each day of the course deletes the previous cluster and creates a new one. You will not need to do anything about `day1` until Day 2.

### If the create command fails

The most common cause is that **port 8080 is already in use** (another program, or a cluster from earlier). Find what is using it:

* macOS / Linux: `lsof -i :8080`
* Windows: `netstat -ano | findstr :8080`

Stop that program, or delete the old cluster (`k3d cluster list`, then `k3d cluster delete <name>`), and run the create command again.

---

## 7. Verify the Cluster Is Working

Run:

```bash
kubectl get nodes
```

Expected result:

* one node
* status `Ready`

Example:

```text
NAME                STATUS   ROLES           AGE   VERSION
k3d-day1-server-0   Ready    control-plane   20s   v1.37.3+k3s1
```

If the node is **not Ready**:

* stop here
* do not proceed
* ask for help

---

## 8. Common Problems (Read This)

Some issues are **very common**:

* Docker is installed but not running
* Docker does not have enough memory allocated (see the minimums above)
* A VPN interferes with networking
* An old or broken Kubernetes configuration exists in `~/.kube/config`

If something behaves strangely:

* do **not** randomly reinstall everything
* read the error message carefully
* you may use an LLM to help *understand* the error, but remain in control of the fix

---

## 9. Final Checkpoint (Mandatory)

Before continuing, you must be able to run **all three commands successfully**:

```bash
docker version
kubectl get nodes
k3d version
```

If any of these fail:

* stop
* fix the issue
* ask for help

Cloud native systems assume unstable environments.
Your local setup must not be one of them.

> This setup step is intentionally boring and sometimes frustrating. This is what real cloud-native work looks like before the fun begins.

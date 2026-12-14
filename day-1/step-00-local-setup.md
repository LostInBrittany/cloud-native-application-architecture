# Local Environment Setup (Important)

Before moving forward, we must ensure that **everyone has a working local environment**.
All the following steps are prerequisites for the rest of the module.

⚠️ **Do not skip this section.**
Small issues here will become major blockers later.

---

## 0. Get the Course Repository

Every command in this course runs **from the root of the course repository**. Clone it once and stay in it:

```bash
git clone https://github.com/LostInBrittany/cloud-native-application-architecture.git
cd cloud-native-application-architecture
```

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

> Background: [kubectl, kubeconfig and contexts](./concepts.md#kubectl-kubeconfig-and-contexts)

`kubectl` is the command-line tool used to interact with Kubernetes clusters.

### Verify installation

```bash
kubectl version --client
```

Expected result:

* a client version is displayed
* no error message

The cluster runs Kubernetes v1.37 (k3s v1.37.3), and `kubectl` must be **within one minor version** of it: **1.36, 1.37 or 1.38**. An older client may behave oddly (some commands and flags used in this course do not exist in it); a much newer one may too.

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

## 4. `helm` (Package Manager for Kubernetes)

Helm installs ready-made applications ("charts") into a cluster. It is used in the optional Day 2 step and in the Day 3 observability stack. You need **Helm 4 or later**.

### Install

**macOS** (Homebrew):

```bash
brew install helm
```

**Linux** (official install script):

```bash
curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-4 | bash
```

**Windows**: in WSL2 use the Linux command above; from PowerShell either of these works:

```powershell
choco install kubernetes-helm
winget install Helm.Helm
```

### Verify installation

```bash
helm version
```

Expected result: a version starting with `v4.`.

---

## 5. `oha` (HTTP Load Generator)

`oha` sends many HTTP requests and measures latency. You will need it on Day 4 (autoscaling), and a quick install now avoids a detour later.

**macOS** (Homebrew):

```bash
brew install oha
```

**Linux / WSL2**: download a release binary from [https://github.com/hatoo/oha/releases](https://github.com/hatoo/oha/releases), or, if you have Rust installed:

```bash
cargo install oha
```

**Windows** (PowerShell):

```powershell
winget install hatoo.oha
```

Verify with `oha --version`.

---

## 6. Machine Requirements

The whole course runs on a local cluster, so your laptop matters:

* **8 GB of RAM minimum** on the laptop
* **Docker must be allowed to use at least 6 GB** (Docker Desktop: Settings → Resources → Memory; on Windows, the WSL2 limit in `.wslconfig`)
* about 10 GB of free disk space for images

Day 1 is light. Later days run more pods (and, on Day 3, an observability stack), so fix the memory setting now.

Measured peak memory used by the k3d containers (`docker stats --no-stream`, Apple Silicon, k3s v1.37.3):

| Day | Peak memory |
|-----|-------------|
| Day 1 | about 1.4 GB |
| Day 2 | about 1.8 GB |
| Day 3 | about 4.5 GB (server about 2 GB, each agent about 1.2 to 1.4 GB), with the full observability stack running |
| Day 4 | about 2.6 GB (the challenge cluster is smaller) |

---

## 7. Pre-pull and Build the Images (Do This at Home)

Classroom networks are slow, and Docker Hub rate-limits anonymous pulls. **Before the first session**, from the root of the repository, run:

```bash
./scripts/prepull.sh
./scripts/build-all.sh
```

* `prepull.sh` downloads the third-party images used during the course (base images, k3s, curl, nginx, the Day 3 observability images, and so on) into your local Docker. Later, `scripts/import-day.sh` copies the ones each day needs into that day's cluster, so the cluster does not have to download them. (k3s's own system images, such as Traefik and CoreDNS, are downloaded when a cluster is created: they cannot be pre-loaded this way.)
* `build-all.sh` builds every service image of the course once (a few minutes). The steps then import the images they need into the cluster; Day 3 and Day 4 rely on this build.

If both are already done, class starts faster for everyone.

---

## 8. Creating the Local Kubernetes Cluster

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

## 9. Verify the Cluster Is Working

> Background: [Kubernetes architecture at a glance](./concepts.md#kubernetes-architecture-at-a-glance)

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

## 10. Common Problems (Read This)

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

## 11. Final Checkpoint (Mandatory)

Before continuing, you must be able to run **all these commands successfully**:

```bash
docker version
kubectl get nodes
k3d version
helm version
oha --version
```

If any of these fail:

* stop
* fix the issue
* ask for help

Cloud native systems assume unstable environments.
Your local setup must not be one of them.

> This setup step is intentionally boring and sometimes frustrating. This is what real cloud-native work looks like before the fun begins.

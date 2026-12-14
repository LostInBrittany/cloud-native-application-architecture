# Day 1 – Concepts Companion

This page explains, in one place, the ideas behind Day 1: first the morning's mindset (what cloud native means, its constraints, who does what), then the concepts the afternoon labs rely on. Read it before class, or dip into it when a step uses a word you do not know.

Each entry follows the same shape: what it is, why it matters, where you will see it today, common pitfalls, and where to go further.

## Table of contents

**Morning: the cloud native mindset**

1. [What cloud native means (and does not)](#what-cloud-native-means-and-does-not)
2. [The four architectural constraints](#the-four-architectural-constraints)
3. [Containerized legacy vs cloud native: the twelve-factor app](#containerized-legacy-vs-cloud-native-the-twelve-factor-app)
4. [DevOps, platform engineering and SRE](#devops-platform-engineering-and-sre)
5. [The CNCF landscape as layers](#the-cncf-landscape-as-layers)

**Afternoon: the labs**

6. [Containers and isolation](#containers-and-isolation)
7. [Image vs container](#image-vs-container)
8. [Containers are not (only) Docker](#containers-are-not-only-docker)
9. [Layers and build caching](#layers-and-build-caching)
10. [Tags vs digests](#tags-vs-digests)
11. [Immutability](#immutability)
12. [Configuration outside the image](#configuration-outside-the-image)
13. [Ephemeral filesystem and logs on stdout](#ephemeral-filesystem-and-logs-on-stdout)
14. [k3s, k3d and real clusters](#k3s-k3d-and-real-clusters)
15. [kubectl, kubeconfig and contexts](#kubectl-kubeconfig-and-contexts)
16. [Kubernetes architecture at a glance](#kubernetes-architecture-at-a-glance)
17. [Getting local images into the cluster](#getting-local-images-into-the-cluster)
18. [Desired state and the reconciliation loop](#desired-state-and-the-reconciliation-loop)
19. [Anatomy of a manifest: declarative vs imperative](#anatomy-of-a-manifest-declarative-vs-imperative)
20. [Pods](#pods)
21. [Pod status, events and kubectl describe](#pod-status-events-and-kubectl-describe)
22. [Deployments and ReplicaSets](#deployments-and-replicasets)
23. [Labels and selectors](#labels-and-selectors)
24. [Services and EndpointSlices](#services-and-endpointslices)
25. [Cluster DNS and service discovery](#cluster-dns-and-service-discovery)
26. [ClusterIP, NodePort and LoadBalancer, and host ports](#clusterip-nodeport-and-loadbalancer-and-host-ports)
27. [Horizontal scaling and statelessness](#horizontal-scaling-and-statelessness)
28. [Connection-level load balancing](#connection-level-load-balancing)

---

# Morning: the cloud native mindset

## What cloud native means (and does not)

**What it is:** The CNCF defines cloud native technologies as those that let organisations build and run scalable applications in modern, dynamic environments (public, private and hybrid clouds), with containers, service meshes, microservices, immutable infrastructure and declarative APIs as typical examples. The tools are examples, not the definition. The intent is systems that are resilient, manageable and observable, that engineers can change often and predictably, with automation doing the routine work.

**Why it matters:** If cloud native meant "runs in containers" or "runs on Kubernetes", moving an application there would be enough. It is not: an application lifted unchanged into a container keeps every assumption that made it fragile (one instance, local state, manual fixes). Cloud native is an architectural style, a response to scale, change and failure. It is judged by how the system behaves when things go wrong, not by which tools it uses.

**How you'll see it today:** The morning discussion in the [Day 1 README](./README.md#what-cloud-native-is-and-is-not). In the afternoon, notice that the labs are less about commands than about properties: an image that never changes, a Pod you can delete without fear, a service found by name.

**Common pitfalls:**

* Equating cloud native with a tool list, then measuring maturity by how many tools are installed.
* Confusing cloud native with "in the cloud". The same principles apply on premises, and a hand-managed VM in a public cloud is not cloud native.

**Go further:** [CNCF cloud native definition](https://github.com/cncf/toc/blob/main/DEFINITION.md)

## The four architectural constraints

**What it is:** Four constraints come back all week:

* **Statelessness:** an instance keeps nothing that matters between requests; state lives in a database, cache or object store built to keep it.
* **Immutability:** what runs is never changed in place; it is replaced by a new version.
* **Horizontal scalability:** capacity grows by adding identical instances, not by growing one machine.
* **Failure as a normal condition:** machines, networks and dependencies fail all the time, and the system must keep working, perhaps in a degraded mode.

They depend on each other. You can only add and replace instances freely if they are stateless and immutable, and you only survive failure if replacing an instance is routine.

**Why it matters:** Each constraint removes a class of problems, and breaking one quietly brings them back. A session kept in memory breaks scaling; a hand-patched server breaks repeatability; an instance that cannot be killed safely turns every node failure into an incident. Kubernetes assumes these constraints; it does not enforce them for you.

**How you'll see it today:** Immutability in [Step 1.2](./step-01-containers.md#step-12--build-the-container-image), failure as normal in [Step 2.6](./step-02-deploy-to-k8s.md#step-26--prove-self-healing-the-aha-moment), horizontal scaling and statelessness in [Optional Step A](./step-02-deploy-to-k8s.md#optional-step-a--scaling-the-application-replicas). The morning question, "what breaks if you run five instances?", tests all four at once.

**Common pitfalls:**

* Reading "stateless" as "no state anywhere". It means the state is outside the instance.
* Treating the constraints as Kubernetes rules. They are architecture rules; Kubernetes only makes violations visible sooner.

**Go further:** [Immutability](#immutability) and [horizontal scaling and statelessness](#horizontal-scaling-and-statelessness) on this page · [The Twelve-Factor App](https://12factor.net/)

## Containerized legacy vs cloud native: the twelve-factor app

**What it is:** A **containerized legacy** application is an existing application packaged in a container without changing how it works: it may still write to local disk, keep sessions in memory, read configuration from a file baked into the image, or need a person to start things in the right order. The **Twelve-Factor App**, written at Heroku in 2011 and now maintained as an open-source project, lists the properties that let an application run well on a platform. The factors you will meet this week:

* **III. Config:** configuration comes from the environment.
* **IV. Backing services:** databases, caches and queues are attached resources, found by URL.
* **VI. Processes:** the application runs as stateless processes.
* **VII. Port binding:** the application serves on a port it is given.
* **IX. Disposability:** fast start, graceful shutdown.
* **XI. Logs:** logs are event streams written to stdout.

**Why it matters:** The difference is architectural, not technological. A container brings packaging and isolation; it does not make an application scalable or resilient. Teams that containerize without changing the design often find that Kubernetes makes their problems worse: Pods are restarted and moved, and an application that assumed a stable server breaks in new ways.

**How you'll see it today:** The course services follow the factors: `PORT`, `APP_NAME` and `SERVICE_B_URL` come from the environment (III, IV, VII), logs go to stdout (XI), nothing is kept locally (VI), and they shut down cleanly on SIGTERM (IX, explained on Day 2). Use the factors as a lens during the [morning exercise](./README.md#short-exercise-discussion).

**Common pitfalls:**

* Ticking the factors like a checklist. Each one has a reason; know the reason.
* Expecting cloud native behaviour from software you cannot change (a vendor product, say). Running it in a container can still be worthwhile, but it stays what it is.

**Go further:** [The Twelve-Factor App](https://12factor.net/) · [Configuration outside the image](#configuration-outside-the-image) · [Ephemeral filesystem and logs on stdout](#ephemeral-filesystem-and-logs-on-stdout)

## DevOps, platform engineering and SRE

**What it is:** Three answers to "who builds, runs and fixes the system?":

* **DevOps** is a culture and a set of practices, not a job title. The people who build a service also take part in running it, with shared goals, automation and fast feedback instead of a hand-over "over the wall" to operations.
* **Platform engineering** builds an internal platform (self-service tools, templates, documented "golden paths") so that application teams can deploy, observe and operate their services without each one becoming a Kubernetes expert. The platform is a product, and developers are its users.
* **Site Reliability Engineering (SRE)**, from Google, treats operations as a software problem. Reliability targets are explicit **service level objectives (SLOs)**, and the gap between the target and 100% is an **error budget** the team can spend on change. Repetitive manual work, called **toil**, is measured and automated away.

**Why it matters:** Cloud native shifts responsibilities. Kubernetes gives teams powerful self-service, and with it the power to break things. Someone has to decide what developers configure themselves (health checks, resources, scaling) and what the platform provides (clusters, gateways, observability). Unclear ownership is a common reason cloud native projects stall.

**How you'll see it today:** Today you wear every hat on your own laptop: you build the image (developer), create the cluster (platform) and check that the service survives a deleted Pod (reliability). The later days separate the hats: resources and probes on Day 2, observability on Day 3, security and access control on Day 4.

**Common pitfalls:**

* Renaming the operations team "DevOps" without changing how work is shared.
* Building a platform without asking its users, who then work around it.
* Aiming for 100% availability. It is impossible and freezes change; an SLO states how much unreliability is acceptable.

**Go further:** [Site Reliability Engineering – Google](https://sre.google/sre-book/table-of-contents/) · [CNCF Platforms white paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/)

## The CNCF landscape as layers

**What it is:** The Cloud Native Computing Foundation (CNCF), part of the Linux Foundation, hosts Kubernetes and well over a hundred other open-source projects, each at a maturity level: **sandbox**, **incubating** or **graduated**. Its landscape chart also lists the commercial products around them, more than a thousand entries. Rather than learning names, group them by the problem they solve:

| Layer | Problem it solves | Examples in this course |
|-------|-------------------|-------------------------|
| Runtime | Run, isolate and orchestrate workloads | containerd, Kubernetes, k3s |
| Networking | Connect services, let traffic in | CoreDNS, Gateway API, Traefik |
| Observability | Understand what the system is doing | Prometheus, OpenTelemetry, Fluent Bit, Grafana, Loki, Tempo |
| Delivery | Package, configure and ship changes | Helm, Kustomize (Argo CD and Flux as next steps) |

Not every tool in the course is a CNCF project: Traefik, Grafana, Loki and Tempo come from companies (Traefik Labs, Grafana Labs). The layers matter more than the badges.

**Why it matters:** The landscape is a map, not a shopping list. Every tool added has to be learned, upgraded, secured and debugged, so tool sprawl is itself an architectural risk, and simplicity is a feature. Kubernetes is the control plane the other pieces plug into, not the whole solution. A useful test for any new tool: which layer is it in, what problem does it solve there, and is that problem already solved?

**How you'll see it today:** Mostly the runtime layer (Docker builds, `containerd` runs, k3s orchestrates), plus a little networking with Services and DNS. The other layers arrive one day at a time: delivery with Helm on Day 2, the Gateway API and observability on Day 3, Kustomize on Day 4.

**Common pitfalls:**

* Picking tools before naming the problem ("we need a service mesh").
* Reading "graduated" as "recommended for us". It signals maturity and adoption, not fit.

**Go further:** [CNCF landscape](https://landscape.cncf.io/) · [CNCF projects](https://www.cncf.io/projects/)

---

# Afternoon: the labs

## Containers and isolation

**What it is:** A container is an ordinary Linux process that the kernel isolates from the others. Namespaces give it its own view of process IDs, network and filesystem; cgroups limit the CPU and memory it can use. There is no second operating system inside: all containers on a machine share the host kernel. Think of apartments in one building rather than separate houses.

**Why it matters:** Containers start in milliseconds and cost little, so we can run many of them and replace them freely. The shared kernel is also why isolation is weaker than a virtual machine, which is a security topic we come back to on Day 4.

**How you'll see it today:** In [Step 1.5](./step-01-containers.md#step-15--stop-and-restart-the-container), `/info` reports a small PID that never changes, while your host sees the same process under a much larger one. That is the PID namespace at work.

**Common pitfalls:**

* "A container is a lightweight VM" is a useful first picture but a wrong one: no guest kernel, no hypervisor.
* Docker Desktop on macOS and Windows runs containers inside a Linux VM, so "the host kernel" there is that VM's kernel.
* A container runs as **root** unless the image or the Pod says otherwise. The course images switch to an ordinary user with `USER node` in their `Dockerfile` ([Step 1.1](./step-01-containers.md#step-11--inspect-the-service)); Day 4 shows how Kubernetes can enforce it.

**Go further:** [Containers – kubernetes.io](https://kubernetes.io/docs/concepts/containers/)

## Image vs container

**What it is:** An image is a packaged, read-only filesystem plus metadata (default command, exposed port, environment). A container is a running instance of an image. The relationship is the one between a class and an object, or a recipe and a cooked dish: one image, as many containers as you like.

**Why it matters:** Build once, run anywhere, many times. The thing you tested is exactly the thing you deploy, which is the base of reproducible delivery.

**How you'll see it today:** [Step 1.2](./step-01-containers.md#step-12--build-the-container-image) builds `echo-service:dev` (the image); [Step 1.3](./step-01-containers.md#step-13--run-the-container-locally) runs it (a container). `docker images` lists images, `docker ps` lists containers.

**Common pitfalls:**

* Saying "I changed the container" when you changed the image, or the other way round. Containers are throw-away; images are the artifact.
* Forgetting `--rm` leaves stopped containers behind (`docker ps -a`).

**Go further:** [Images – kubernetes.io](https://kubernetes.io/docs/concepts/containers/images/)

## Containers are not (only) Docker

**What it is:** Docker made containers popular, but the formats are now open standards. The **Open Container Initiative (OCI)**, founded in 2015 under the Linux Foundation, publishes three specifications: the **image spec** (what an image is: layers plus a config and a manifest), the **runtime spec** (how to run a container from an unpacked image) and the **distribution spec** (how registries store and serve images). Any tool that follows them can build, store or run the same images. The work is split into layers of tools:

| Layer | What it does | Examples |
|-------|--------------|----------|
| Low-level runtime | Creates the isolated process (namespaces, cgroups) from the OCI runtime spec | `runc`, `crun`, `youki`, gVisor (`runsc`), Kata Containers |
| High-level runtime | Pulls and stores images, manages container lifecycles, calls the low-level runtime | `containerd`, CRI-O |
| Engine / CLI | The developer-facing tool | Docker, Podman, `nerdctl` |
| Image builder | Turns a build recipe into an OCI image | BuildKit (behind `docker build`), Buildah (behind `podman build`), Cloud Native Buildpacks |

A `Dockerfile` is therefore just a build recipe format, not something tied to Docker. BuildKit, Buildah and other builders all read it; Podman and Buildah also accept the neutral name `Containerfile` for the same syntax. The image they produce is an OCI image that runs anywhere.

**Why it matters:** Kubernetes does not use Docker. Since Kubernetes 1.24 (2022) the kubelet talks only to runtimes that implement its **Container Runtime Interface (CRI)**, in practice `containerd` or CRI-O. This does not break anything for you, because the images `docker build` produces are standard OCI images. It also explains a few things you will meet: the cluster has its own image store, separate from your laptop's Docker, and the commands on a node are not `docker` commands. Knowing the layers also lets you choose: rootless Podman on a workstation, a daemonless builder in CI, a sandboxed runtime such as gVisor for untrusted workloads.

**How you'll see it today:** You build with Docker, but the k3s nodes run `containerd`. That is why [Step 2.1](./step-02-deploy-to-k8s.md#step-21--ensure-the-image-is-available-to-the-cluster) needs `k3d image import`: it copies the image from Docker's store into each node's `containerd` store. To look inside a node with the CRI tool instead of Docker, run (optional):

```bash
docker exec k3d-day1-server-0 crictl images | grep echo-service
docker exec k3d-day1-server-0 crictl ps
```

**Common pitfalls:**

* "Kubernetes dropped Docker support, so my Docker images no longer work." Wrong: only the Docker *engine* stopped being a Kubernetes runtime; the images are OCI images and run unchanged.
* Assuming `docker images` on your laptop shows what the cluster has. It shows Docker's store, not the nodes' `containerd` store.
* Podman is largely command-compatible with Docker (`alias docker=podman` works for most of this course), but tools that expect the Docker socket, such as k3d, need extra setup with Podman.

**Go further:** [Open Container Initiative](https://opencontainers.org/) · [Container runtimes – kubernetes.io](https://kubernetes.io/docs/setup/production-environment/container-runtimes/) · [Dockershim removal FAQ – kubernetes.io](https://kubernetes.io/blog/2022/02/17/dockershim-faq/) · [Podman](https://podman.io/)

## Layers and build caching

**What it is:** Each instruction in a `Dockerfile` that changes the filesystem (`COPY`, `RUN`, ...) produces a **layer**. Layers are stacked, stored once and shared between images. When you rebuild, Docker reuses every layer up to the first instruction whose inputs changed, and rebuilds everything after it.

**Why it matters:** Order is performance. Dependencies change rarely and your code changes constantly, so install dependencies first and copy the source last: a code edit then rebuilds only the last layers instead of re-downloading `node_modules`.

**How you'll see it today:** In [Step 1.1](./step-01-containers.md#step-11--inspect-the-service), the `echo-service` `Dockerfile` copies `package*.json` and runs `npm ci --omit=dev` before `COPY server.js`. Rebuild twice after touching only `server.js` and watch the first layers reported as `CACHED` (optional, if you want to see it).

**Common pitfalls:**

* `COPY . .` before installing dependencies defeats the cache.
* A secret copied into an early layer stays in the image even if a later layer deletes it.

**Go further:** [Docker build cache](https://docs.docker.com/build/cache/)

## Tags vs digests

**What it is:** A **tag** (`echo-service:dev`) is a human-friendly, movable label on an image: it can be re-pointed at a different image tomorrow. A **digest** (`image@sha256:...`) is a hash of the content: it identifies exactly one image forever.

**Why it matters:** "Immutable image" is only true if you can name it immutably. A mutable tag such as `latest` means two nodes can run different code under the same name. Production setups pin versions or digests; this course pins exact third-party versions for the same reason.

**How you'll see it today:** The course uses a `:dev` tag for its own images, which is convenient locally but mutable. That is part of why rebuilding `echo-service:dev` needs the extra work in [Step 2.1](./step-02-deploy-to-k8s.md#step-21--ensure-the-image-is-available-to-the-cluster). `docker images --digests` shows digests.

**Common pitfalls:**

* Assuming `:dev` or `:latest` means "newest". It means whatever the last person tagged.
* Re-tagging a published version instead of releasing a new one.

**Go further:** [Images – kubernetes.io](https://kubernetes.io/docs/concepts/containers/images/#image-names)

## Immutability

**What it is:** You never patch a running container or log in to fix it. To change anything you build a **new image** and replace the running instances with new ones. The old image is untouched and can be redeployed at any time.

**Why it matters:** It removes configuration drift (servers that slowly become different from each other), makes deployments repeatable and makes rollback trivial: go back to the previous image. It is one of the core constraints from the morning session.

**How you'll see it today:** [Step 1.2](./step-01-containers.md#step-12--build-the-container-image) ("this image will never change") and the warning in [Step 2.5](./step-02-deploy-to-k8s.md#step-25--debug-like-an-engineer) about changes made inside a container via `kubectl exec`.

**Common pitfalls:**

* Treating `kubectl exec` as a deployment tool. Any change is lost when the Pod is replaced.
* Mutable data (uploads, sessions) kept inside the container; see [Ephemeral filesystem](#ephemeral-filesystem-and-logs-on-stdout).

**Go further:** [Images – kubernetes.io](https://kubernetes.io/docs/concepts/containers/images/)

## Configuration outside the image

**What it is:** Anything that differs between environments (names, URLs, feature flags, credentials) is supplied when the container starts, most simply as environment variables. The image stays identical in every environment.

**Why it matters:** If configuration is baked in, you need one image per environment, and the thing you tested is no longer the thing you ship. External configuration lets one artifact move from laptop to production.

**How you'll see it today:** `docker run -e APP_NAME=...` in [Step 1.3](./step-01-containers.md#step-13--run-the-container-locally); the `env:` list of the Deployment in [Step 2.2](./step-02-deploy-to-k8s.md#step-22--inspect-and-apply-the-kubernetes-manifest); and `SERVICE_B_URL` in [Step 3](./step-03-communication.md#context-the-application-architecture), which you change with `kubectl set env` without touching the image. Day 2 introduces ConfigMaps and Secrets.

**Common pitfalls:**

* Hard-coding a URL in code "just for now".
* Putting secrets in plain `env:` values in a manifest; Day 2 shows the better path.

**Go further:** [Define environment variables for a container – kubernetes.io](https://kubernetes.io/docs/tasks/inject-data-application/define-environment-variable-container/)

## Ephemeral filesystem and logs on stdout

**What it is:** A container's writable layer lives and dies with the container. Anything written there vanishes when the container is removed or the Pod is replaced. Applications therefore write logs to **standard output / standard error** and let the platform collect them; durable data goes to external storage.

When a Pod does need disk, it mounts a **volume**: an `emptyDir` volume is scratch space that lives as long as the Pod, and a PersistentVolumeClaim requests storage that outlives it. The stateless services of this course need neither.

**Why it matters:** Pods are replaced all the time. State kept locally is lost; logs kept in a local file are lost with it. Treating the filesystem as disposable is what makes replacement safe.

**How you'll see it today:** [Step 1.5](./step-01-containers.md#step-15--stop-and-restart-the-container) (restart, nothing remembered) and `kubectl logs deployment/echo-service` in [Step 2.5](./step-02-deploy-to-k8s.md#step-25--debug-like-an-engineer).

**Common pitfalls:**

* `kubectl logs deployment/<name>` follows a single Pod. With several replicas, use a label selector: `kubectl logs -l app=echo-service --prefix`.
* Logs of a deleted Pod are gone from `kubectl logs`; keeping them needs log shipping (Day 3).

**Go further:** [Logging architecture – kubernetes.io](https://kubernetes.io/docs/concepts/cluster-administration/logging/) · [Volumes – kubernetes.io](https://kubernetes.io/docs/concepts/storage/volumes/)

## k3s, k3d and real clusters

**What it is:** **k3s** is a lightweight, CNCF-certified Kubernetes distribution packaged as a single binary. **k3d** is a small tool that runs k3s nodes as Docker containers, so a whole cluster fits on a laptop and is created or deleted in seconds. A "real" cluster (managed cloud service or on-premises) runs the same Kubernetes API on separate machines.

**Why it matters:** The API you learn (Pods, Deployments, Services) is the same everywhere, so skills transfer. What differs is the environment around it: k3d's nodes are containers, images come from your local Docker, and the built-in load balancer maps to a port on your laptop. Knowing which behaviours are Kubernetes and which are the local setup avoids surprises later.

**How you'll see it today:** [Step 0](./step-00-local-setup.md#8-creating-the-local-kubernetes-cluster) creates the cluster with a pinned k3s image and `-p "8080:8080@loadbalancer"`; `kubectl get nodes` shows a node named `k3d-day1-server-0`.

**Common pitfalls:**

* Assuming every local workflow (importing images, a `LoadBalancer` on `localhost`) exists on a cloud cluster. It does not.
* Host port 8080 already in use: delete the old cluster or stop the other program.

**Go further:** [Kubernetes components – kubernetes.io](https://kubernetes.io/docs/concepts/overview/components/) · [k3d](https://k3d.io/)

## kubectl, kubeconfig and contexts

**What it is:** `kubectl` is only a client: every command becomes an HTTPS request to a cluster's API server. Which cluster, and with which credentials, comes from a **kubeconfig** file (`~/.kube/config` by default, or the files listed in the `KUBECONFIG` environment variable). A kubeconfig holds clusters, users and **contexts**. A context ties a cluster to a user (and optionally a default namespace), and one context is the current one.

**Why it matters:** The same command does very different things depending on the current context. On a laptop that is a nuisance; at work, running `kubectl delete` against production instead of a test cluster is a classic incident. Always know where your commands are going.

**How you'll see it today:** `k3d cluster create day1` in [Step 0](./step-00-local-setup.md#8-creating-the-local-kubernetes-cluster) adds a context named `k3d-day1` to your kubeconfig and makes it current. Each later day creates a new cluster and switches the context again. Check where you are with:

```bash
kubectl config current-context
kubectl config get-contexts
```

**Common pitfalls:**

* A leftover context pointing at a deleted cluster: commands hang, then time out. Switch with `kubectl config use-context k3d-day1` (see also [Common problems](./step-00-local-setup.md#10-common-problems-read-this)).
* Version skew: `kubectl` must be within one minor version of the cluster, so 1.36 to 1.38 for this course's v1.37 ([Step 0](./step-00-local-setup.md#2-kubectl-kubernetes-cli)). An older client can lack commands and flags.
* A kubeconfig contains credentials. Sharing the file shares access to the cluster.

**Go further:** [Organizing cluster access using kubeconfig files – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/organize-cluster-access-kubeconfig/) · [Version skew policy](https://kubernetes.io/releases/version-skew-policy/)

## Kubernetes architecture at a glance

**What it is:** A cluster has a **control plane** and **nodes**. In the control plane:

* the **API server** is the front door: every client (kubectl, controllers, nodes) reads and writes objects through it;
* a **datastore** keeps every object: etcd in most clusters, SQLite by default in a single-server k3s;
* the **scheduler** picks a node for each new Pod;
* the **controller manager** runs the controllers that reconcile desired and actual state, the Deployment and ReplicaSet controllers among them.

On every node, the **kubelet** starts and watches the Pods assigned to that node through the container runtime (`containerd` here), and **kube-proxy** programs the rules that make Services work. Add-ons such as CoreDNS run as ordinary Pods.

**Why it matters:** Knowing which component does what tells you where to look. A Pod stuck in `Pending` is a scheduling question; a Pod stuck in `ContainerCreating` or `ImagePullBackOff` is a question for the kubelet and runtime on one node; a Service that sends no traffic is usually a selector question. Components only talk through the API server, which is why `kubectl` can show you everything.

**How you'll see it today:** k3s packages all of these in one process, so your single node `k3d-day1-server-0` is both control plane and worker. `kubectl get pods -n kube-system` lists the add-ons (CoreDNS, Traefik, metrics-server and others). Day 2 adds worker nodes: see [Nodes and the control plane](../day-2/concepts.md#nodes-and-the-control-plane).

**Common pitfalls:**

* Thinking `kubectl` talks to the nodes. It only talks to the API server.
* Thinking a stopped control plane stops your application. Running Pods keep running; what stops is every change, including self-healing.

**Go further:** [Kubernetes components – kubernetes.io](https://kubernetes.io/docs/concepts/overview/components/) · [k3s architecture](https://docs.k3s.io/architecture)

## Getting local images into the cluster

**What it is:** A cluster node pulls images from a **registry**; it cannot see the images in your laptop's Docker. With k3d you copy an image into the nodes using `k3d image import`. The Pod's `imagePullPolicy` then decides whether the node looks for the image again: with `IfNotPresent`, a node that already holds an image of that name will not check for a newer one.

**Why it matters:** This explains the classic failure modes. Forget the import and the Pod stays in `ImagePullBackOff` (the node tries Docker Hub and fails). Rebuild a `:dev` image and import it, and the old Pods still run the old code, because Pods only pick up an image when they are created.

**How you'll see it today:** [Step 2.1](./step-02-deploy-to-k8s.md#step-21--ensure-the-image-is-available-to-the-cluster): after every rebuild, run both `k3d image import ... -c day1` and `kubectl rollout restart deployment/<name>`. The warning in [Step 3.1](./step-03-communication.md#step-31--build-and-import-images) repeats it for `service-a` and `service-b`.

**Common pitfalls:**

* Importing the image but not restarting the Deployment: nothing changes.
* Importing into the wrong cluster: `-c day1` must match the cluster name.
* On a real cluster you would push to a registry instead; the restart idea stays the same.

**Go further:** [Images – kubernetes.io](https://kubernetes.io/docs/concepts/containers/images/#image-pull-policy)

## Desired state and the reconciliation loop

**What it is:** Kubernetes is **declarative**. You do not say "start a container"; you submit an object that describes what you want (image, number of replicas, configuration) and Kubernetes stores it. **Controllers** then run a loop forever: observe the actual state, compare it to the desired state, act to close the gap. A thermostat is the usual analogy: you set 20 degrees, it heats or cools as needed, you never press "heat".

**Why it matters:** Failures become routine. When a Pod dies, actual state no longer matches desired state, and a controller fixes it with no human involved. It also makes your configuration reviewable and repeatable: a manifest in Git is the system's intended state.

**How you'll see it today:** [Step 2.6](./step-02-deploy-to-k8s.md#step-26--prove-self-healing-the-aha-moment): delete a Pod and watch a new one appear. `kubectl apply -f` sends desired state; `kubectl get pods -w` shows the loop reacting.

**Common pitfalls:**

* Thinking `kubectl apply` "runs" something. It records intent; the work happens asynchronously.
* Hand-editing live objects (`kubectl patch`, `kubectl scale`) makes the cluster drift away from the manifest in Git.

**Go further:** [Controllers – kubernetes.io](https://kubernetes.io/docs/concepts/architecture/controller/) · [Objects in Kubernetes](https://kubernetes.io/docs/concepts/overview/working-with-objects/)

## Anatomy of a manifest: declarative vs imperative

**What it is:** Every Kubernetes object has the same skeleton:

* `apiVersion` and `kind`: the type of object and the version of its API (`apps/v1` for a Deployment, `v1` for core objects such as a Service);
* `metadata`: its name, namespace, labels and annotations;
* `spec`: the desired state, written by you;
* `status`: the actual state, written by Kubernetes. It never goes in a manifest.

Working **declaratively** means keeping manifests in files, ideally in Git, and sending them with `kubectl apply -f`; Kubernetes works out what to change. Working **imperatively** means commands that change live objects directly: `kubectl create`, `scale`, `set env`, `patch`, `edit`.

**Why it matters:** The file is the reviewable, repeatable record of what should run. Imperative commands are handy for exploring and in emergencies, but each one makes the live cluster differ from the files, and the next `kubectl apply` resets every field the file sets. The rest of the course (Helm on Day 2, Kustomize on Day 4) builds on the declarative way.

**How you'll see it today:** [Step 2.2](./step-02-deploy-to-k8s.md#step-22--inspect-and-apply-the-kubernetes-manifest) asks you to read the manifest before applying it. Compare it with what the cluster stores: `kubectl get deployment echo-service -o yaml` shows your `spec` plus defaults, and a `status` section. Step 3 uses imperative commands on purpose (`kubectl patch`, `kubectl scale`, `kubectl set env`): each time, the files in `k8s/day-1/` stop matching the cluster.

**Common pitfalls:**

* Saving the output of `kubectl get -o yaml` as a manifest: it carries `status`, defaults and bookkeeping fields that do not belong in a file.
* YAML is whitespace-sensitive. `kubectl diff -f <file>` and `kubectl apply --dry-run=server -f <file>` check a file before it changes anything.
* Guessing field names. `kubectl explain deployment.spec.replicas` documents any field from the command line.

**Go further:** [Objects in Kubernetes – kubernetes.io](https://kubernetes.io/docs/concepts/overview/working-with-objects/) · [Object management](https://kubernetes.io/docs/concepts/overview/working-with-objects/object-management/)

## Pods

**What it is:** A Pod is the smallest thing Kubernetes schedules: one or more tightly coupled containers that share a network identity (one IP address) and can share storage. Most Pods contain a single container. Pods are **disposable**: they get a new name and a new IP each time they are created.

**Why it matters:** Because a Pod can be replaced at any moment, nothing should depend on its name or IP, and nothing important should live inside it. This is the practical meaning of "failure is normal".

**How you'll see it today:** `kubectl get pods` throughout; in [Step 2.4](./step-02-deploy-to-k8s.md#step-24--access-the-service) the `hostname` from `/info` is the Pod name, and it changes after you delete the Pod.

**Common pitfalls:**

* Creating bare Pods by hand: nothing recreates them if they die. Use a Deployment.
* Using a Pod IP as an address; use a Service.

**Go further:** [Pods – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/)

## Pod status, events and kubectl describe

**What it is:** A Pod goes through **phases**: `Pending` (accepted, but not running yet: waiting for a node or for its images), `Running`, `Succeeded` or `Failed` (for Pods that finish), and `Unknown`. The `STATUS` column of `kubectl get pods` is more precise: it says why a container is waiting or has stopped. The ones you are most likely to meet:

| STATUS | What it means | Look at |
|--------|---------------|---------|
| `ContainerCreating` | The node is pulling the image or preparing the container | Nothing yet; if it lasts, the events |
| `ErrImagePull`, `ImagePullBackOff` | The image could not be pulled; the kubelet retries with growing delays | The image name and tag; in this course, whether you ran `k3d image import` |
| `CrashLoopBackOff` | The container starts, exits and is restarted with growing delays (up to five minutes) | `kubectl logs <pod> --previous`, the logs of the run that crashed |
| `CreateContainerConfigError` | The configuration refers to something missing, such as a ConfigMap or Secret | The events |
| `Pending` for a long time | No node can take the Pod | The events: the scheduler says why |

**Events** are short records the cluster keeps about what happened to an object: scheduled, pulling image, started, back-off, killed. `kubectl describe pod <name>` shows the Pod's configuration, its state and, at the bottom, its recent events. It is the first command to run when a Pod is not `Running`.

**Why it matters:** Most Pod problems explain themselves in the events. Reading them before changing anything turns guessing into diagnosis, a habit the whole course builds towards.

**How you'll see it today:** [Step 2.3](./step-02-deploy-to-k8s.md#step-23--verify-that-its-running) sends you to `kubectl describe pod` if the Pod is not running. To see a failure on purpose (optional), deploy an image that does not exist, read its status and events, then clean up:

```bash
kubectl create deployment broken --image=echo-service:does-not-exist
kubectl get pods -l app=broken
kubectl describe pod -l app=broken
kubectl delete deployment broken
```

**Common pitfalls:**

* Reading only `STATUS` and `RESTARTS`. The reason is in the events and in the `--previous` logs.
* Events expire, after one hour by default. Look soon, or list a whole namespace's events in order with `kubectl get events --sort-by=.lastTimestamp`.
* Taking `Running` for "working". The process is up, not necessarily ready to serve; Day 2's readiness probes close that gap.

**Go further:** [Pod lifecycle – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/) · [Debug Pods – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/)

## Deployments and ReplicaSets

**What it is:** A **Deployment** declares "run N copies of this Pod template". It does not create Pods itself: it manages a **ReplicaSet**, whose only job is to keep exactly N matching Pods alive. When you change the template (a new image, say), the Deployment creates a new ReplicaSet and moves Pods over gradually, which is how rolling updates and rollbacks work (Day 2).

**Why it matters:** It is the standard way to run a stateless service: self-healing, scalable and updatable from a single object.

**How you'll see it today:** The Deployment in [Step 2.2](./step-02-deploy-to-k8s.md#step-22--inspect-and-apply-the-kubernetes-manifest). Run `kubectl get deployments,replicasets,pods` and note the Pod names: `<deployment>-<replicaset-hash>-<random>`. `kubectl scale` in [Optional Step A](./step-02-deploy-to-k8s.md#step-a1--increase-the-number-of-replicas) changes `spec.replicas`.

**Common pitfalls:**

* Deleting a Pod managed by a Deployment "to get rid of it": it comes back. Scale or delete the Deployment instead.
* `kubectl rollout restart` is not magic: it changes the Pod template, so a new ReplicaSet is created.

**Go further:** [Deployments – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) · [ReplicaSet](https://kubernetes.io/docs/concepts/workloads/controllers/replicaset/)

## Labels and selectors

**What it is:** **Labels** are key/value tags on objects (`app: echo-service`). A **selector** picks all objects whose labels match. Kubernetes uses them instead of hard-wired references: a Deployment finds "its" Pods, and a Service finds the Pods to send traffic to, by matching labels.

**Why it matters:** Loose coupling by tags is what lets Pods come and go freely. It is also the source of the most common silent bug: a selector that matches nothing produces no error, only an empty Service.

**How you'll see it today:** In [Step 2.2](./step-02-deploy-to-k8s.md#step-22--inspect-and-apply-the-kubernetes-manifest), `spec.selector.matchLabels` and the Pod template labels in the Deployment, and `spec.selector` in the Service, all say `app: echo-service`. `kubectl get all -l app=echo-service` and `kubectl delete pod -l app=echo-service` use a label selector from the command line.

**Common pitfalls:**

* A Deployment's `selector` must match its Pod template labels, otherwise the API rejects it.
* A typo in a Service selector gives a Service with no endpoints; check with `kubectl get endpointslices -l kubernetes.io/service-name=<svc>`.

**Go further:** [Labels and selectors – kubernetes.io](https://kubernetes.io/docs/concepts/overview/working-with-objects/labels/)

## Services and EndpointSlices

**What it is:** A **Service** gives a changing set of Pods one stable virtual IP and a stable name. It selects Pods by label and forwards connections to them. The list of ready Pod addresses behind a Service is tracked in **EndpointSlice** objects, kept up to date by a controller. The older `Endpoints` API is deprecated (since Kubernetes 1.33) in favour of EndpointSlices.

**Why it matters:** Clients need an address that survives Pod replacement and scaling. A Service is that address, and it is also the mechanism that stops sending traffic to a Pod that has just been deleted.

**How you'll see it today:** The Service in [Step 2.2](./step-02-deploy-to-k8s.md#step-22--inspect-and-apply-the-kubernetes-manifest). In [Optional Step B](./step-02-deploy-to-k8s.md#step-b1--inspect-the-service) run `kubectl get endpointslices -l kubernetes.io/service-name=echo-service -o yaml` and see one address per Pod.

**Common pitfalls:**

* `port` (what clients call) and `targetPort` (what the container listens on) are different fields.
* The Service is not a process or a machine you can look at; it is rules programmed on each node by kube-proxy.

**Go further:** [Service – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/service/) · [EndpointSlices](https://kubernetes.io/docs/concepts/services-networking/endpoint-slices/)

## Cluster DNS and service discovery

**What it is:** The cluster runs a DNS server. Every Service gets a name, `<service>.<namespace>.svc.cluster.local`, and Pods are configured so that the short name works inside the same namespace. A client asks for `service-b` and receives the Service's stable IP. This is **service discovery**: finding a dependency by name instead of by address.

**Why it matters:** Addresses change constantly; names do not. Code and configuration refer to `http://service-b:8080` and never to an IP, and the same manifests work in any cluster.

**How you'll see it today:** [Step 3](./step-03-communication.md#context-the-application-architecture): `service-a` calls `http://service-b:8080` (the value of `SERVICE_B_URL`). The temporary `curl` Pod in [Optional Step A](./step-02-deploy-to-k8s.md#step-a2--call-the-service-repeatedly) calls `echo-service:8080` by name from inside the cluster.

**Common pitfalls:**

* The short name only works from the same namespace. From another namespace, use `service-b.<namespace>`. Today everything runs in the `default` namespace; Day 2 introduces [namespaces](../day-2/concepts.md#namespaces).
* DNS names resolve only inside the cluster. From your laptop you go through the load balancer.

**Go further:** [DNS for Services and Pods – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/)

## ClusterIP, NodePort and LoadBalancer, and host ports

**What it is:** A Service has a **type**, and each type builds on the previous one. `ClusterIP` (the default) is reachable only inside the cluster. `NodePort` also opens a port, from 30000 to 32767 by default, on every node and forwards it to the Service; it is rarely used directly. `LoadBalancer` adds an externally reachable entry point in front: on a cloud provider, a real load balancer with its own IP; in k3s, a built-in component called **servicelb** that claims the Service's port on the nodes. With k3d, the `-p "8080:8080@loadbalancer"` flag links that node port to port 8080 on your laptop.

**Why it matters:** Exposing everything externally is both a security and a cost problem. Internal services stay `ClusterIP`; only the entry point is exposed. And a host port can be bound only once: with k3s's built-in load balancer, two `LoadBalancer` Services on the same port cannot both work, and the second stays `<pending>`. Later in the course a single gateway will route many services through one entry point.

**How you'll see it today:** `echo-service` is a `LoadBalancer` in [Step 2](./step-02-deploy-to-k8s.md#step-24--access-the-service). In [Step 3](./step-03-communication.md#port-8080-can-only-be-used-once) you switch it to `ClusterIP` with `kubectl patch` so `service-a` can take port 8080, and `service-b` stays `ClusterIP`. `kubectl get service` shows `TYPE` and `EXTERNAL-IP`.

**Common pitfalls:**

* `EXTERNAL-IP` stuck on `<pending>`: another `LoadBalancer` Service already uses that port.
* In [Step 1.3](./step-01-containers.md#step-13--run-the-container-locally) `docker run` uses 9090 because the cluster already owns 8080 on your laptop.

**Go further:** [Service types – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/service/#publishing-services-service-types) · Day 2: [servicelb and host-port clashes](../day-2/concepts.md#servicelb-and-host-port-clashes)

## Horizontal scaling and statelessness

**What it is:** **Horizontal scaling** means handling more load by running more identical copies, rather than a bigger single machine. It only works if copies are interchangeable, that is, **stateless**: any instance can answer any request because nothing important is kept in one instance's memory or disk.

**Why it matters:** It is the core of the morning's "five instances" question. State held in memory (a counter, a session) gives different answers depending on which copy you hit, and a Pod replaced mid-session loses it. State belongs in an external store, and the instances stay disposable.

**How you'll see it today:** [Optional Step A](./step-02-deploy-to-k8s.md#optional-step-a--scaling-the-application-replicas): `kubectl scale deployment echo-service --replicas=3`, then call `/info` and compare `hostname` and `pid`. [Optional Step C](./step-02-deploy-to-k8s.md#optional-step-c--killing-pods-while-serving-traffic) shows that with several replicas, deleting a Pod causes no failed requests.

**Common pitfalls:**

* Scaling an application that keeps state locally gives inconsistent behaviour, not more capacity.
* One replica means a gap while a deleted Pod is replaced; that is the argument for running several.

**Go further:** [Deployments – scaling](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/#scaling-a-deployment)

## Connection-level load balancing

**What it is:** A Service balances **connections**, not requests. When a client opens a TCP connection, one backend Pod is chosen for that connection, and every request sent over it goes to the same Pod. Spreading individual requests needs something that understands HTTP: a proxy, a service mesh or a gateway.

**Why it matters:** Many HTTP clients use keep-alive and reuse one connection for many requests. A caller with a long-lived connection therefore pins itself to one backend, and adding replicas does not spread its load. Scaling a service is not enough to share the work; how clients connect matters too. The distribution is also not a strict round-robin.

**How you'll see it today:** In [Optional Step B](./step-02-deploy-to-k8s.md#step-b2--how-requests-are-distributed) and the optional experiment in [Step 3](./step-03-communication.md#optional-observe-load-balancing-in-action): a `curl` loop (a new connection each time) shows several `service-b` Pods, but calling through `service-a` returns the same `service-b` Pod every time, because its `fetch` keeps the connection open.

**Common pitfalls:**

* Expecting an even spread after scaling up with a single long-lived client.
* Assuming Kubernetes gives session affinity by default; it does not.

**Go further:** [Virtual IPs and service proxies – kubernetes.io](https://kubernetes.io/docs/reference/networking/virtual-ips/)

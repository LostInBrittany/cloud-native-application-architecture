# Day 1 – Foundations & Cloud Native Mindset

## Objectives of the Day

At the end of this day, you should be able to:

* Explain what **cloud native architecture** means beyond buzzwords
* Identify the **core architectural constraints** of cloud native systems
* Distinguish cloud native applications from “containerized legacy” systems
* Understand the role of containers and **immutability**
* Set up and validate a **local Kubernetes cluster** using `k3d`
* Deploy and run a **first containerized service**, locally and in Kubernetes

Day 1 is about **foundations**.
We deliberately move slowly to ensure everyone starts from a solid and shared base.

> New to these ideas? Read [concepts.md](./concepts.md) first.

### Concepts you'll meet today

Each one is explained in [concepts.md](./concepts.md).

Morning:

* [What the cloud is](./concepts.md#what-the-cloud-is-characteristics-service-and-deployment-models), [Infrastructure as Code, and pets vs cattle](./concepts.md#infrastructure-as-code-and-pets-vs-cattle), [redundancy, multi-cloud and sovereignty](./concepts.md#redundancy-multi-cloud-and-sovereignty)
* [What cloud native means (and does not)](./concepts.md#what-cloud-native-means-and-does-not) and [the four architectural constraints](./concepts.md#the-four-architectural-constraints)
* [Decoupling compute and storage, and APIs](./concepts.md#decoupling-compute-and-storage-and-apis), [monoliths, microservices and the distributed monolith](./concepts.md#monoliths-microservices-and-the-distributed-monolith)
* [Containerized legacy vs cloud native: the twelve-factor app](./concepts.md#containerized-legacy-vs-cloud-native-the-twelve-factor-app)
* [DevOps, platform engineering and SRE](./concepts.md#devops-platform-engineering-and-sre) and [the CNCF landscape as layers](./concepts.md#the-cncf-landscape-as-layers)

Afternoon:

* [Why orchestration: Compose, Swarm, Kubernetes and managed clusters](./concepts.md#why-orchestration-compose-swarm-kubernetes-and-managed-clusters)
* [Containers and isolation](./concepts.md#containers-and-isolation)
* [Image vs container](./concepts.md#image-vs-container), [containers are not (only) Docker](./concepts.md#containers-are-not-only-docker), [layers and build caching](./concepts.md#layers-and-build-caching), [tags vs digests](./concepts.md#tags-vs-digests)
* [Immutability](./concepts.md#immutability) and [configuration outside the image](./concepts.md#configuration-outside-the-image)
* [Ephemeral filesystem and logs on stdout](./concepts.md#ephemeral-filesystem-and-logs-on-stdout)
* [k3s, k3d and real clusters](./concepts.md#k3s-k3d-and-real-clusters), [kubectl, kubeconfig and contexts](./concepts.md#kubectl-kubeconfig-and-contexts), [Kubernetes architecture at a glance](./concepts.md#kubernetes-architecture-at-a-glance)
* [Getting local images into the cluster](./concepts.md#getting-local-images-into-the-cluster)
* [Desired state and the reconciliation loop](./concepts.md#desired-state-and-the-reconciliation-loop) and [anatomy of a manifest: declarative vs imperative](./concepts.md#anatomy-of-a-manifest-declarative-vs-imperative)
* [Pods](./concepts.md#pods), [Pod status, events and kubectl describe](./concepts.md#pod-status-events-and-kubectl-describe), [Deployments and ReplicaSets](./concepts.md#deployments-and-replicasets), [labels and selectors](./concepts.md#labels-and-selectors)
* [Services and EndpointSlices](./concepts.md#services-and-endpointslices), [cluster DNS and service discovery](./concepts.md#cluster-dns-and-service-discovery)
* [ClusterIP, NodePort and LoadBalancer, and host ports](./concepts.md#clusterip-nodeport-and-loadbalancer-and-host-ports)
* [Horizontal scaling and statelessness](./concepts.md#horizontal-scaling-and-statelessness) and [connection-level load balancing](./concepts.md#connection-level-load-balancing)

---

## Context

Cloud native architecture is not defined by tools, platforms, or vendors.
It is defined by a set of **constraints** imposed by modern environments:

* Infrastructure is ephemeral
* Failures are normal, frequent, and expected
* Scaling is horizontal
* Systems evolve continuously

Kubernetes does not magically solve these problems.
It **enforces** assumptions that architectures must respect.

Today, we focus on:

* building a shared mental model,
* challenging implicit assumptions,
* preparing a local environment that will be used for the rest of the module.

---

## Morning – What “Cloud Native Architecture” Really Means

> Slides: the seven morning decks, as PDF, with a summary of each, are in [slides/](./slides/README.md).

### Objectives

The goals of the morning session are to:

* Align vocabulary and mental models
* Break common misconceptions around “cloud native”
* Frame the **architectural constraints** that drive design decisions

Before touching Kubernetes or YAML, it is essential to understand *why* these systems exist.

---

### What Cloud Native *Is* (and Is Not)

> Background: [What cloud native means (and does not)](./concepts.md#what-cloud-native-means-and-does-not)

Topics discussed:

* Cloud native is **not**:

  * “running in containers”
  * “using Kubernetes”
  * “deploying on the cloud”
* Cloud native **is**:

  * an architectural style
  * a response to scale, change, and failure
  * a set of constraints that shape system design

We revisit the CNCF definition with a **2026 perspective**, focusing on intent rather than tooling.

---

### Core Architectural Constraints

> Background: [The four architectural constraints](./concepts.md#the-four-architectural-constraints)

We will come back to these constraints throughout the module:

* **Statelessness**
* **Immutability**
* **Horizontal scalability**
* **Failure as a normal condition**

Key idea:

> In cloud native systems, infrastructure is unreliable by design.
> Architecture must assume this from day one.

---

### Cloud Native vs “Containerized Legacy”

> Background: [Containerized legacy vs cloud native: the twelve-factor app](./concepts.md#containerized-legacy-vs-cloud-native-the-twelve-factor-app)

We compare:

* monolithic or stateful applications packaged in containers
* applications *designed* for elasticity, replication, and failure

The difference is architectural, not technological.

---

### DevOps, Platform Teams, and SRE (Updated View)

> Background: [DevOps, platform engineering and SRE](./concepts.md#devops-platform-engineering-and-sre)

We clarify roles that are often confused:

* Developers
* Platform / DevOps teams
* Site Reliability Engineering (SRE)

And how cloud native architecture reshapes responsibilities between them.

---

### CNCF Ecosystem – An Updated View

> Background: [The CNCF landscape as layers](./concepts.md#the-cncf-landscape-as-layers)

Rather than listing tools, we focus on **layers**:

* Runtime
* Networking
* Observability
* Delivery

Important framing points:

* Kubernetes is the **control plane**, not “the solution”
* Tool sprawl is itself an architectural risk
* Simplicity is a feature

---

### Short Exercise (Discussion)

> Take an application you know.
> What breaks if you run **five instances** of it at the same time?

This question will guide many decisions later in the module.

---

## Afternoon – Containers & Local Kubernetes Setup

The afternoon is focused on **making cloud native constraints concrete**.

Expect friction. This is normal.

---

### Step 0 – Local Environment Setup (Important)

👉 [Go to Step 0: Local Environment Setup](./step-00-local-setup.md)


---

### Step 1 – Containers as Immutable Artifacts

👉 [Go to Step 1: Containers as Immutable Artifacts](./step-01-containers.md)

---

### Step 2 – Deploying echo-service to Kubernetes

👉 [Go to Step 2: Deploying echo-service to Kubernetes](./step-02-deploy-to-k8s.md)

---

### Step 3 – Service-to-Service Communication

👉 [Go to Step 3: Service-to-Service Communication](./step-03-communication.md)

---

### End-of-Day 1 Summary

Before ending Day 1, you should be comfortable explaining:

* Why containers are immutable artifacts
* Why Kubernetes manages **desired state**
* Why Pods are disposable
* Why Services exist
* Why scaling breaks bad architectures

Day 2 will build on this by:

* externalizing configuration properly
* managing updates and rollouts
* treating Kubernetes as a **platform**, not just a scheduler

---

### Reflection (5–10 minutes)

Answer briefly:

* What was new or surprising today?
* What assumptions were challenged?
* What would break if we ran **10 instances** of this service?

We will build on these answers tomorrow.

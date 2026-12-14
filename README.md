
# Cloud Native Application Architecture (2026-2027 version)

Pedagogical material for the 2026-2027 version of the **Cloud Native Application Architecture** module.

## Module Overview

This module aims to help you **design, understand, and experiment with modern cloud native architectures**, as they are built and operated today in real-world engineering teams.

The approach is intentionally **pragmatic and progressive**.
Instead of presenting a large number of tools or isolated demos, you will **build a distributed application step by step**, discovering along the way the constraints, architectural decisions, and trade-offs that are inherent to cloud native systems.

At the end of these 4 days, you are not expected to be “Kubernetes experts”.
However, you should be able to:

* understand **why** certain cloud native architectures work (or fail),
* communicate effectively with DevOps, Platform, and SRE teams,
* design a **reasonable, maintainable, and evolvable** cloud native architecture.

---

## Learning Objectives

By the end of this module, you will be able to:

* Understand the principles and constraints of **cloud native application development**
* Choose appropriate **technologies and architectural patterns** for distributed systems
* Design, develop, and deploy a **microservices-based application**
* Understand the role of Kubernetes as an **application platform**
* Manage configuration and behavior in **highly distributed environments**
* Identify when advanced concepts (service mesh, serverless, etc.) are relevant, and when they are not

---

## Pedagogical Approach

This module follows a **hands-on, architecture-first approach**:

* ~30% theory, ~70% practice
* One **continuous case study** over the 4 days
* Progressive complexity, aligned with real-world usage
* Tooling kept **deliberately minimal** to focus on concepts

You will work with:

* Containers and container images
* A local Kubernetes cluster
* A small set of cooperating services
* Real deployment, configuration, and failure scenarios

The goal is not to memorize commands or YAML files, but to **reason about architecture**.

---

## Use of LLMs (ChatGPT, Copilot, etc.)

Using LLM-based assistants is **explicitly allowed** in this module.

However:

* LLMs are tools, not substitutes for understanding
* You are expected to:

  * understand what you apply,
  * explain architectural decisions,
  * reason about failures and trade-offs

Copy/paste without comprehension will not help you during discussions or evaluations.

In professional environments, engineers use AI assistants – **but remain responsible for their systems**.
This module follows the same philosophy.

---

## Technical Environment

All exercises are designed to run **locally**, without relying on public cloud providers.

You will use:

* Containers (Docker or compatible runtime)
* A local Kubernetes cluster (based on **k3d**, which runs k3s in Docker)
* Kubernetes-native mechanisms for deployment, configuration, and observation

Time is explicitly allocated at the beginning of the module to:

* install required tools,
* verify environments,
* create a working Kubernetes cluster.

### Tool versions

| Tool | Version |
|------|---------|
| Docker (Desktop or Engine) | recent, with at least 6 GB of memory for the Docker VM |
| `k3d` | v5.9.0 |
| Kubernetes (k3s image) | `rancher/k3s:v1.37.3-k3s1`, pinned in every `k3d cluster create` command |
| `kubectl` | within one minor of the v1.37 server: 1.36, 1.37 or 1.38 |
| Node.js | 26 (the services build on `node:26-alpine`; you do not need Node on your laptop) |
| Helm | 4 or later (Day 2 optional step, Day 3 observability stack) |
| `oha` | recent (HTTP load generator, Day 4 autoscaling) |

You use **one fresh k3d cluster per day** (`day1` to `day4`, plus `brokenprod` for the Day 4 challenge): each day starts by deleting the previous cluster. Third-party images and Helm charts are pinned to exact versions.

### Getting started

1. Clone the repository (`git clone https://github.com/LostInBrittany/cloud-native-application-architecture.git`, then `cd cloud-native-application-architecture`) and follow [Day 1, Step 0](./day-1/step-00-local-setup.md) to install and check the tools. Before class, run `scripts/prepull.sh` and `scripts/build-all.sh` at home: the first downloads the course's third-party images (it avoids classroom network and Docker Hub rate-limit problems; k3s's own system images are still downloaded when each cluster is created), the second builds every service image.
2. **Run everything from the repository root.** All `scripts/*.sh` and all commands in the steps (`kubectl apply -f k8s/...`, `scripts/import-day.sh ...`) assume the repo root as the working directory, unless a step tells you to `cd` somewhere (and then tells you to come back).
3. Each day has a **`concepts.md`** companion: the theory behind the day's steps, one short entry per concept (what it is, why it matters, where you will see it, common pitfalls). Read it first if an idea is new to you; each step links to the entries it relies on.

Expect some friction – this is part of working with distributed systems.

---

## Repository Structure

This repository is your **workspace for the entire module**.

It is structured by **learning progression**, not by tools:

```text
.
├── day-1/        # Foundations and environment setup (README, concepts.md, steps)
├── day-2/        # Kubernetes as an application platform
├── day-3/        # Cloud native patterns and observability
├── day-4/        # Production readiness and the final challenge
├── services/     # Application services (intentionally minimal), one folder per day
├── k8s/          # Kubernetes manifests, one folder per day (day-1 ... day-4)
├── scripts/      # Helper scripts: build-all.sh, import-day.sh, prepull.sh, images.txt
└── img/          # Images used by the step documents
```

Each `day-N/` folder contains a `README.md` (objectives and plan), a `concepts.md` (theory companion) and the `step-*.md` documents.

### Helper scripts

All scripts are run **from the repository root**:

* `scripts/prepull.sh` – pulls every third-party image listed in `scripts/images.txt` (run it before class)
* `scripts/build-all.sh` – builds every service image with the tags used in the docs and manifests (`scripts/build-all.sh 4-challenge` builds only the Day 4 challenge images)
* `scripts/import-day.sh <day> <cluster>` – imports one day's images into the k3d cluster, for example `scripts/import-day.sh 2 day2`: the images you built, plus that day's third-party images that you pre-pulled (digest-pinned images are skipped)

### Conventions used in the steps

* **Inspect, then apply.** The repository ships the manifest for every step. You are not asked to type YAML: open the file, read the explanation in the step (the snippets match the file), then `kubectl apply -f` it. Each step changes one thing, so you can see its effect.
* **Optional (for fast finishers).** Material labelled this way is extra: it is never needed for the next steps, and you can skip it when time is short. It appears in Day 2 (Option C, bring your own code, in step 1, and the Helm step) and in Day 4 (user namespaces and ValidatingAdmissionPolicy in step 1, in-place pod resize and the PDB-blocks-a-drain demo in step 2). All Day 3 steps are core. Nothing else is cut for time.
* **Rebuilt images.** When a step rebuilds an image that keeps its tag, you import it again (`k3d image import ... -c dayN`) and run `kubectl rollout restart deployment/<name>`, because Kubernetes does not re-pull an image it already has.

You are expected to:

* modify this repository throughout the module,
* add configuration, manifests, and documentation,
* use it as a **living architectural notebook**.

---

## 4-Day Course Structure

### [Day 1 – Cloud Native Foundations](./day-1/README.md)

* What “cloud native” really means
* Core constraints of distributed systems
* Containers and immutability
* Local Kubernetes installation and setup (k3d)
* First containerized service, deployed to Kubernetes
* Service-to-service communication

---

### [Day 2 – Kubernetes as a Platform](./day-2/README.md)

* Building and deploying a service on a multi-node cluster
* Namespaces and executing commands in running containers
* Resource requests and limits
* Configuration (ConfigMaps and Secrets) and rollouts
* Health probes
* Scheduling: taints, tolerations and affinity
* Optional (for fast finishers): Helm

---

### [Day 3 – Cloud Native Patterns & Observability](./day-3/README.md)

* Exposing services: Ingress, then the Gateway API (Traefik)
* Resilience patterns: graceful degradation, timeouts, retries and backoff
* The three pillars of observability: logs (Fluent Bit and Loki), metrics (Prometheus) and traces
* **OpenTelemetry** and Tempo: instrumentation and context propagation
* Debugging a broken distributed application (“Break me” challenge)

---

### [Day 4 – Production Readiness & Final Challenge](./day-4/README.md)

* Security hardening and NetworkPolicy
* Autoscaling (HPA) and availability guarantees (PDB)
* Access control with RBAC
* Multi-environment configuration with Kustomize
* **The Final Challenge**: a comprehensive production incident simulation
* Beyond the basics: when to use service mesh and serverless (and when not to), and a certification path

---

## Evaluation & Expectations

Evaluation focuses on **understanding and reasoning**, not on feature completeness.

You may be asked to:

* explain architectural choices,
* justify trade-offs,
* analyze failures or limitations,
* present a clear architecture diagram.

Clear thinking matters more than perfect YAML.

---

## Final Note

Cloud native architecture is not about using *all* the tools.
It is about **choosing the right level of complexity for a given problem**.

Throughout this module, you will learn not only *how* to build distributed systems, but also **when not to**.

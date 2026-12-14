# Day 1 – Morning Slide Decks

The Day 1 morning is taught from these seven decks. Each section below lists what a deck covers and the key ideas to take away, and points to the matching entries of [concepts.md](../concepts.md), which explains them in more depth.

The decks are visual: one idea per slide, many drawings and diagrams, and most of the explanation is given orally. Use this page and `concepts.md` as the written counterpart.

| # | Deck | PDF |
|---|------|-----|
| 01 | Architecture des développements Cloud Natif (course introduction) | [PDF](./01-architecture-des-developpements-cloud-natif.pdf) |
| 02 | Introduction to the Cloud | [PDF](./02-introduction-to-the-cloud.pdf) |
| 03 | Cloud Native applications | [PDF](./03-cloud-native-applications.pdf) |
| 04 | DevOps and SRE | [PDF](./04-devops-and-sre.pdf) |
| 05 | CNCF Ecosystem – An updated view | [PDF](./05-cncf-ecosystem.pdf) |
| 06 | Containers | [PDF](./06-containers.pdf) |
| 07 | Introduction to Kubernetes | [PDF](./07-introduction-to-kubernetes.pdf) |

The Docker and Kubernetes sketchnotes in decks 06 and 07 are by Aurélie Vache, used with her permission. Her books *Understanding Docker in a visual way* and *Understanding Kubernetes in a visual way* are excellent companions to this course.

---

## 01 – Architecture des développements Cloud Natif

The course introduction.

**Key ideas:**

* The four days: constraints and foundations (Day 1), Kubernetes as a platform (Day 2), patterns and observability (Day 3), mesh and serverless, "why, not hype" (Day 4).
* We build understanding first, complexity later.
* The rules: hands-on work, LLMs are allowed, understanding before copy/paste, questions are encouraged.

## 02 – Introduction to the Cloud

A history of how we got to the cloud, what the cloud actually is, and why depending on a single cloud provider is a risk.

**Key ideas:**

* **From mainframes to the cloud.** Mainframes and dumb terminals, PCs, intranets, the web (Tim Berners-Lee at CERN), dotcom data centers full of small servers, hosting companies on bare metal, then virtual machines. Bare metal gives control but costs money and flexibility; VMs carve one machine into several and bring flexibility.
* **What makes a cloud, not just VM hosting.** The five NIST essential characteristics: on-demand self-service, broad network access, resource pooling (multi-tenancy, location independence), rapid elasticity, measured service (usage monitored and billed).
* **Service models.** IaaS (the provider gives processing, storage, networks), PaaS (the provider gives building blocks such as application servers and databases), SaaS (the customer uses the provider's software), and Data as a Service.
* **Infrastructure as Code, "the perfect companion to a cloud".** Infrastructure managed with scripts and configuration files. Pets vs cattle: servers are an interchangeable herd, not unique pets nursed by hand. IaC comes in imperative, declarative and environment-aware flavours (tools: Terraform, Ansible, Chef, Puppet).
* **Deployment models.** Private, community, public and hybrid clouds, and multi-cloud.
* **Redundancy always has a price, and so does not having it.** One app server and one database; then a load balancer and session affinity; then database replication; from RAID disks to twin data centers. The same question returns with the cloud: what if the cloud provider fails?
* **The risks of a single provider go beyond outages:** geopolitics, geoeconomics, distortion of competition, data sovereignty (CLOUD Act, PRISM), compliance (GDPR, sector regulations), and vendor lock-in, both technical (proprietary APIs) and cost-based (data transfer fees).
* **The European answer.** European providers (OVHcloud, Scaleway, Clever Cloud) and the "cloud de confiance" and sovereign cloud initiatives, to protect critical data from extra-territorial laws.

**Go deeper:** [What the cloud is](../concepts.md#what-the-cloud-is-characteristics-service-and-deployment-models) · [Infrastructure as Code, and pets vs cattle](../concepts.md#infrastructure-as-code-and-pets-vs-cattle) · [Redundancy, multi-cloud and sovereignty](../concepts.md#redundancy-multi-cloud-and-sovereignty)

## 03 – Cloud Native applications

What a cloud native application is, what it really needs, and what it does not.

**Key ideas:**

* **Cloud native** means building, deploying and managing applications for cloud environments: scalable, flexible, resilient applications that can change quickly. The goals are efficiency, cost and availability.
* **The usual checklist** is decoupling compute and storage, stateless applications, immutable infrastructure, microservices, APIs, containers and orchestration. The deck unpacks it, then trims it.
* **APIs**, explained with the restaurant analogy: you (the client) order from the waiter (the API), who brings the request to the kitchen (the server).
* **Decoupling compute and storage**, with WordPress as the running example. Moving the database to its own server is not enough: sessions in memory and uploaded media on local disk still tie users to one server. Sessions go to Redis and media to object storage (S3), and only then is the application (mostly) stateless and able to scale.
* **Monolith vs microservices.** One deployable containing everything, or many small services each owning its data.
* **Immutable infrastructure**, through GitOps: everything as code, Git as the single source of truth, operations through Git workflows.
* **From bare metal to VMs to containers**, and the Dockerfile → build → image → run → container pipeline. Containers make a developer's life easy; operating many of them in production by hand does not scale, which is where an orchestrator such as Kubernetes comes in.
* **"Cloud native is about culture, not containers"** (the talk by Holly Cummins). You can be cloud native without microservices (cloud native monoliths exist), without containers (PaaS, FaaS) and without Kubernetes (IaC, other orchestrators). Microservices, containers and orchestrators are means, not goals.
* **What you really need:** decoupled compute and storage, stateless applications, immutable infrastructure, APIs. And beware: microservices that share a domain are just a distributed monolith.

**Go deeper:** [What cloud native means](../concepts.md#what-cloud-native-means-and-does-not) · [The four architectural constraints](../concepts.md#the-four-architectural-constraints) · [Decoupling compute and storage, and APIs](../concepts.md#decoupling-compute-and-storage-and-apis) · [Monoliths, microservices and the distributed monolith](../concepts.md#monoliths-microservices-and-the-distributed-monolith) · [Containerized legacy and the twelve-factor app](../concepts.md#containerized-legacy-vs-cloud-native-the-twelve-factor-app) · [Horizontal scaling and statelessness](../concepts.md#horizontal-scaling-and-statelessness)

## 04 – DevOps and SRE

Where DevOps comes from, and how Site Reliability Engineering turns reliability into numbers.

**Key ideas:**

* **A lineage of ideas:** Extreme Programming (1999), the Agile Manifesto (2001), then DevOps.
* **DevOps is a reaction to the "wall of confusion"**, where developers throw releases over a wall to operations. The goal is for everyone involved to work together, in one continuous loop from plan and code to deploy and monitor.
* **The cloud demands automation and a change of mentality.** Infrastructure that once took a purchase order is now a click or an API call away, which empowers developers, and distributed architectures become the norm.
* **SRE: a software engineer who solves operational problems.**
* **SLI, SLO, SLA.** An SLI is a measurement of how well the service is doing (availability, latency...). An SLO is the target for that SLI over a period, agreed by business, developers and operators. An SLA is the consequence if you miss it (refunds, for example).
* **Error budgets.** The amount of unreliability you accept. While budget remains, ship features fast; when it runs low, slow down and work on reliability.
* **The SRE areas of practice:** metrics, monitoring and alerts; demand forecasting and capacity planning; change management (progressive rollouts, fast detection, safe rollback, automation); emergency response (drills, incident thresholds, blameless postmortems); culture and toil management. Toil is manual, repetitive, automatable work with no lasting value, which grows with the service.

**Go deeper:** [DevOps, platform engineering and SRE](../concepts.md#devops-platform-engineering-and-sre)

## 05 – CNCF Ecosystem – An updated view

How to find your way in the cloud native landscape without collecting tools.

**Key ideas:**

* **Kubernetes is the control plane, not the solution.** It deploys, scales, monitors, repairs and secures your containers, and everything else is built around it.
* **Tool sprawl is an architectural risk.** The CNCF landscape has hundreds of projects; the hard part is choosing.
* **Think in four layers** that every distributed system needs: Runtime, the engine (isolation and immutability: bare metal, VMs, containers); Networking, the communicator (service discovery and traffic: load balancers, Services, Pods); Observability, the eye (logs, metrics and traces, the prerequisite for reliability); Delivery, the automation (everything as code, GitOps).
* **Simplicity wins.** Choose per layer, with focus, rather than adopting the whole landscape.

**Go deeper:** [The CNCF landscape as layers](../concepts.md#the-cncf-landscape-as-layers)

## 06 – Containers

Docker in practice, with Aurélie Vache's sketchnotes: images, layers, registries, containers and the Dockerfile.

**Key ideas:**

* **Docker** is a platform to build, ship and run applications in containers: package once, run anywhere (laptop, Kubernetes, any cloud).
* **The Docker Engine** is a client (the `docker` CLI) talking through a REST API to a daemon (`dockerd`) that manages images, containers, volumes and networks.
* **Images** hold everything an application needs and are named `repository:tag` (`latest` by default). They are made of read-only **layers**, like a layer cake, identified by a hash and shared between images and versions.
* **Build cache.** When building, each instruction reuses a cached layer if nothing changed, or builds a new one. `docker history` shows an image's layers. `docker build --check` reviews a Dockerfile against best practices.
* **Registries** store images (Docker Hub by default, or a private registry). You tag and push to publish, and log in and pull to fetch.
* **A container** is a running instance of an image: the read-only image layers plus a thin writable layer, which is lost when the container is removed. One image, many containers. `docker run` is `docker create` plus `docker start`, and pulls the image if it is missing.
* **Common run options:** `-it` (interactive terminal), `-d` (detached), `-p host:container` (publish a port), `--rm` (remove on exit), `-e` (environment variable), and `docker cp` to copy files.
* **The Dockerfile** is the recipe, its instructions the ingredients: `FROM` (the base image), `COPY`/`ADD`, `RUN`, `ENV`, `EXPOSE`, `USER`, `WORKDIR`, `CMD` and `ENTRYPOINT`, `HEALTHCHECK` and others.

**Go deeper:** [Image vs container](../concepts.md#image-vs-container) · [Containers are not (only) Docker](../concepts.md#containers-are-not-only-docker) (OCI, containerd, Podman, other builders) · [Layers and build caching](../concepts.md#layers-and-build-caching) · [Tags vs digests](../concepts.md#tags-vs-digests) · [Ephemeral filesystem](../concepts.md#ephemeral-filesystem-and-logs-on-stdout)

## 07 – Introduction to Kubernetes

Why we need an orchestrator, how Kubernetes works, what it costs to run, and its basic objects. The second half of the deck (namespaces onwards) is the foundation for Day 2.

**Key ideas:**

* **Why orchestration.** Containers are easy for developers, but operating many of them in production (load balancing, replicas, volumes, dozens of microservices) by hand is not realistic. Docker Compose manages a multi-container stack on one host, Docker Swarm a cluster of Docker hosts, and Kubernetes is a full orchestrator: deployment, scaling, monitoring, repairing, securing.
* **Cluster anatomy.** A control plane (API server, etcd, scheduler, controller manager, cloud controller manager) and worker nodes (kubelet, kube-proxy, Pods). The deck also uses the older names "masters" and "nodes".
* **Desired state management.** YAML manifests describe the target architecture and Kubernetes makes reality match it. The same declarative description can be reused for dev, staging, several clusters or several clouds.
* **Kubernetes vs Docker Swarm.** Not really equivalent: Kubernetes has richer objects and is built for distributed systems and high availability, at the cost of complexity and a learning curve; Swarm is simpler but much more limited.
* **"One does not simply deploy Kubernetes in production".** Tutorials stop at a toy cluster; production means abstraction layers, complex networking, storage, a critical etcd, and security. Kubernetes is insecure by design: securing it to your needs is the administrator's job. Keep Kubernetes and its plugins up to date.
* **Different roles:** cluster operator, cluster administrator, developer. Most companies do not need to operate Kubernetes themselves: choose a certified managed offering.
* **Getting started locally** needs `kubectl` and a local cluster. The deck shows kind and mentions Minikube and k3s; this course uses k3d (k3s in Docker), see [Step 0](../step-00-local-setup.md).
* **The basic bricks:** Pods, Deployments and Services, created from a YAML file.
* **Day 2 foundations** in the second half of the deck: namespaces; `kubectl exec` for debugging; Helm as a package manager; resource requests and limits (CPU is compressible, memory is not), ResourceQuota and LimitRange; liveness, readiness and startup probes; ConfigMaps and Secrets (only base64-encoded, not encrypted); scheduling with taints, tolerations and affinity.

**Go deeper:** [Why orchestration](../concepts.md#why-orchestration-compose-swarm-kubernetes-and-managed-clusters) · [Kubernetes architecture at a glance](../concepts.md#kubernetes-architecture-at-a-glance) · [Desired state](../concepts.md#desired-state-and-the-reconciliation-loop) · [Pods](../concepts.md#pods) · [Deployments and ReplicaSets](../concepts.md#deployments-and-replicasets) · [Services](../concepts.md#services-and-endpointslices) · Day 2: [Namespaces](../../day-2/concepts.md#namespaces), [Requests and limits](../../day-2/concepts.md#requests-and-limits), [Probes](../../day-2/concepts.md#liveness-readiness-and-startup-probes), [ConfigMaps and Secrets](../../day-2/concepts.md#configmaps-and-secrets), [Taints and tolerations](../../day-2/concepts.md#taints-and-tolerations), [Helm](../../day-2/concepts.md#helm-charts-releases-and-values)

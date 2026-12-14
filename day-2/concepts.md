# Day 2 – Concepts Companion

This page explains, in one place, the ideas you need for the Day 2 hands-on steps. Read it before class, or dip into it when a step uses a word you do not know. It assumes you know the Day 1 basics (Pods, Deployments, Services, labels); where Day 2 builds on one of them, the entry links back to the [Day 1 companion](../day-1/concepts.md).

Each entry follows the same shape: what it is, why it matters, where you will see it today, common pitfalls, and where to go further.

## Table of contents

1. [Nodes and the control plane](#nodes-and-the-control-plane)
2. [Namespaces](#namespaces)
3. [servicelb and host-port clashes](#servicelb-and-host-port-clashes)
4. [Inspecting running containers: exec and ephemeral containers](#inspecting-running-containers-exec-and-ephemeral-containers)
5. [Requests and limits](#requests-and-limits)
6. [CPU throttling vs OOMKill](#cpu-throttling-vs-oomkill)
7. [QoS classes](#qos-classes)
8. [Requests without CPU limits](#requests-without-cpu-limits)
9. [ConfigMaps and Secrets](#configmaps-and-secrets)
10. [Secrets are not encrypted](#secrets-are-not-encrypted)
11. [Env vars vs mounted files](#env-vars-vs-mounted-files)
12. [Rollouts and revisions](#rollouts-and-revisions)
13. [Liveness, readiness and startup probes](#liveness-readiness-and-startup-probes)
14. [PID 1, SIGTERM and graceful shutdown](#pid-1-sigterm-and-graceful-shutdown)
15. [The scheduler and node affinity](#the-scheduler-and-node-affinity)
16. [Taints and tolerations](#taints-and-tolerations)
17. [Pod anti-affinity and the rolling-update deadlock](#pod-anti-affinity-and-the-rolling-update-deadlock)
18. [Topology spread constraints](#topology-spread-constraints)
19. [Helm: charts, releases and values](#helm-charts-releases-and-values)
20. [Supply chain: pinning and the Bitnami change](#supply-chain-pinning-and-the-bitnami-change)

---

## Nodes and the control plane

**What it is:** A Kubernetes cluster is a set of **nodes** (machines) split into two roles. The **control plane** stores the desired state (the API server and its database), decides where Pods go (the scheduler) and runs the controllers that keep reality matching the desired state. **Worker nodes** run your Pods through a kubelet. In k3s the control-plane node is called a **server** and a worker is an **agent**. Think of an airport: the control tower decides who lands where, the runways (workers) carry the planes.

**Why it matters:** With one node there is nothing to decide. Placement, spreading replicas, surviving the loss of a machine and reserving hardware all need several nodes, which is why Day 2 starts with a bigger cluster. It also shows what a node is on your laptop: a container, not a real machine.

**How you'll see it today:** [Step 0](./step-00-multi-node-local-setup.md#2-create-the-day-2-cluster) creates one server and two agents with `--agents 2`. `kubectl get nodes` lists three nodes, with the role `control-plane` on `k3d-day2-server-0` only. Day 1 background: [k3s, k3d and real clusters](../day-1/concepts.md#k3s-k3d-and-real-clusters), [desired state](../day-1/concepts.md#desired-state-and-the-reconciliation-loop).

**Common pitfalls:**

* Assuming the server node is "special" for scheduling. In k3s it is a normal, schedulable node, and Pods land on it (you will see this in [Step 8](./step-08-scheduling.md#3-pod-anti-affinity-social-distancing)). Many production clusters taint their control-plane nodes to prevent that.
* Each cluster has its own image store: images imported into `day1` are not in `day2` ([Step 0](./step-00-multi-node-local-setup.md#4-get-the-images-into-the-cluster)).

**Go further:** [Cluster architecture – kubernetes.io](https://kubernetes.io/docs/concepts/architecture/nodes/) · [Kubernetes components – kubernetes.io](https://kubernetes.io/docs/concepts/overview/components/)

## Namespaces

**What it is:** A namespace is a named bucket inside a cluster. Names only need to be unique within one namespace, so `dev` and `prod` can both contain a Deployment called `log-service`. Deleting a namespace deletes everything inside it. Commands act on `default` unless you pass `-n <name>` or `-A` (all namespaces).

**Why it matters:** Namespaces are a **management boundary**: they group resources, avoid name collisions and are the unit to which you attach quotas and permissions. They are *not* a security boundary by themselves: Pods in different namespaces can talk to each other unless a NetworkPolicy says otherwise (Day 4), and they share the same nodes.

**How you'll see it today:** [Step 3](./step-03-namespaces.md#2-deploying-to-multiple-namespaces) applies the same manifest into `dev` and `prod`. Cross-namespace DNS names look like `log-service.dev` (see [cluster DNS](../day-1/concepts.md#cluster-dns-and-service-discovery)). `kubectl get svc -A` shows every namespace at once.

**Common pitfalls:**

* Forgetting `-n` and concluding that "my Pods disappeared" ([Step 3](./step-03-namespaces.md#what-happens-if-you-forget--n)).
* Thinking a namespace isolates *node* resources too. It does not, as the next entry shows.
* Deleting a namespace is destructive and recursive. Check which one you are in first.

**Go further:** [Namespaces – kubernetes.io](https://kubernetes.io/docs/concepts/overview/working-with-objects/namespaces/)

## servicelb and host-port clashes

**What it is:** A Service of type `LoadBalancer` needs something outside the cluster to provide an address. In a cloud, that is a cloud load balancer. k3s ships its own implementation, **servicelb**: for each `LoadBalancer` Service it starts one small `svclb` Pod on every node, and each of those Pods listens on the **host port** of its node. A host port is a port on the machine itself, and only one process per machine can own it.

**Why it matters:** This is a lesson about shared resources. The `default` `log-service` already owns host port 8080 on all three nodes, so the `dev` and `prod` Services (also on 8080) have no free port and their `svclb` Pods stay `Pending`. The application Pods are healthy; only the external entry point is blocked. In a real cloud every Service would get its own load balancer and IP, and there would be no clash.

**How you'll see it today:** [Step 3](./step-03-namespaces.md#why-is-external-ip-pending) shows `EXTERNAL-IP <pending>`, lists the `svclb` Pods in `kube-system`, and has you read the scheduler's reason with `kubectl describe pod`: `didn't have free ports for the requested pod ports`. Background: [ClusterIP, NodePort and LoadBalancer, and host ports](../day-1/concepts.md#clusterip-nodeport-and-loadbalancer-and-host-ports).

**Common pitfalls:**

* Reading `<pending>` as "my app is broken". Check the `svclb` Pods and the scheduler event first.
* Expecting local behaviour to match a cloud. Locally, two `LoadBalancer` Services must use different ports.

**Go further:** [Service type LoadBalancer – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/service/#loadbalancer)

## Inspecting running containers: exec and ephemeral containers

**What it is:** `kubectl exec` starts a new process inside an existing container, so you can check environment variables, test the network from the inside or look at files. When the image has no shell (distroless or `scratch` images), `kubectl debug` can attach a temporary **ephemeral container** to the running Pod. It brings its own tools (for example `busybox`) and, with `--target`, shares the process namespace of the container you are investigating. The Pod also shares one network namespace, so the debug container reaches the app on `localhost`.

**Why it matters:** "Runtime reality vs deployment theory": the manifest says what you asked for, `exec` shows what the process actually sees. Ephemeral containers let you keep minimal, hardened images and still debug them, without rebuilding or restarting the application container.

**How you'll see it today:** [Step 4](./step-04-executing-commands.md#hands-on-debugging-log-service) checks `LOG_LEVEL`, calls the app with `wget` and lists `/app`; the [aside](./step-04-executing-commands.md#aside-debugging-a-container-with-no-shell) uses `kubectl debug -it <pod> --image=busybox:1.38 --target=log-service`. Later, [Step 6.4](./step-06-configmaps-secrets.md#64-a-configmap-change-does-not-restart-anything) and [Step 7](./step-07-health-probes.md#3-the-demo-break-it) use `exec` as a probe into a specific Pod. Day 1 background: [Immutability](../day-1/concepts.md#immutability).

**Common pitfalls:**

* `exec` is a diagnostic tool, not a deployment tool. Anything you change inside is lost when the Pod is replaced.
* `kubectl exec` needs a shell or binary in the image; if it fails with "executable file not found", use `kubectl debug`.

**Go further:** [Ephemeral containers – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/ephemeral-containers/) · [Debug running Pods – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/)

## Requests and limits

**What it is:** For each container you can declare two numbers per resource (CPU and memory). The **request** is what the container needs: the scheduler only places a Pod on a node with enough unreserved capacity for the sum of its requests. The **limit** is the ceiling the container may use: the node enforces it at run time. CPU is measured in cores (`200m` is 0.2 core), memory in bytes (`100Mi`).

**Why it matters:** Kubernetes cannot pack Pods onto nodes sensibly if it does not know their size. Requests are about *placement and fair sharing*, limits are about *protecting the node and its other Pods* from one runaway container. Without either, you get unpredictable neighbours and unpredictable evictions.

**How you'll see it today:** [Step 5](./step-05-resource-management.md#concept) deploys `cpu-stress-test` (limit 200m) and `memory-grabber` (limit 100Mi). `kubectl top pod` shows actual usage; `kubectl describe pod` shows the declared requests and limits.

**Common pitfalls:**

* Treating requests as a measure of use. A request reserves capacity even when the Pod is idle.
* Requests larger than any node can offer leave the Pod `Pending` forever.
* Guessing numbers. Measure real usage under load first (`kubectl top`).

**Go further:** [Resource management for Pods and containers – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)

## CPU throttling vs OOMKill

**What it is:** CPU is **compressible**: if a container wants more than its limit, the kernel simply slows it down (**throttling**), and nothing dies. Memory is **incompressible**: memory in use cannot be taken back, so a container that exceeds its limit is killed by the kernel with an out-of-memory kill. Kubernetes reports it as `OOMKilled`, with exit code **137** (128 + signal 9, `SIGKILL`). The kubelet then restarts the container, and repeated failures show up as `CrashLoopBackOff` with growing delays.

**Why it matters:** The two failures look completely different. Throttling is silent: the app is just slow, with higher latency and no error. OOMKill is loud but late: the process disappears mid-request. Knowing which one you are looking at tells you whether to raise a limit, fix a leak or change the design.

**How you'll see it today:** [Step 5.1](./step-05-resource-management.md#1-cpu-starvation-throttling) caps `cpu-stress-test` near `200m` in `kubectl top`; [Step 5.2](./step-05-resource-management.md#2-memory-oom-killing) shows `Last State: Terminated`, `Reason: OOMKilled`, `Exit Code: 137` in `kubectl describe pod`.

**Common pitfalls:**

* Looking for a crash when the symptom is slowness: a low CPU limit never produces an error.
* A memory limit is also a *design* constraint: an in-memory cache that grows with traffic will eventually be OOMKilled.
* `OOMKilled` is the container being killed for its own limit; a node under memory pressure evicts whole Pods instead (next entry).

**Go further:** [Resource management – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/) · [Node-pressure eviction – kubernetes.io](https://kubernetes.io/docs/concepts/scheduling-eviction/node-pressure-eviction/)

## QoS classes

**What it is:** Kubernetes derives a **Quality of Service class** for every Pod from its requests and limits. `Guaranteed`: every container has requests equal to limits for CPU and memory. `Burstable`: some request or limit is set, but not `Guaranteed`. `BestEffort`: nothing is set at all. You never write the class; it appears in `status.qosClass`.

**Why it matters:** When a node runs short of memory it must evict someone. The class strongly influences the order: roughly `BestEffort` first, `Burstable` next, `Guaranteed` last (the kubelet also considers how far each Pod exceeds its requests, and Pod priority). Declaring resources is therefore also declaring how important the Pod is.

**How you'll see it today:** [Step 5.3](./step-05-resource-management.md#3-quality-of-service-qos-classes) reads `status.qosClass` with `kubectl get pod ... -o jsonpath`. `cpu-stress-test` is `Burstable`; `log-service` declares nothing, so it is `BestEffort` (kept that way for short manifests, not as a good example).

**Common pitfalls:**

* Leaving production Pods `BestEffort`: they are the first victims on any crowded node.
* Assuming `Guaranteed` means "never restarted". It means "evicted last", and it can still be OOMKilled for exceeding its own limit.

**Go further:** [Pod Quality of Service classes – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/pod-qos/)

## Requests without CPU limits

**What it is:** A contested practice: set CPU **requests** but no CPU **limits**. The argument for: a CPU limit throttles you even when the node has idle cores, while the request already guarantees a fair share when the node is busy. The argument against: with no limit, a noisy neighbour can consume all spare CPU, latency becomes less predictable, and tests on an idle cluster do not show it. For **memory** there is no debate: set a limit.

**Why it matters:** It is a real trade-off between efficiency (use idle capacity) and predictability (known worst case), and teams choose differently. The goal here is not a right answer but being able to defend one.

**How you'll see it today:** The [debate box in Step 5.3](./step-05-resource-management.md#a-debate-requests-without-cpu-limits) asks what you would pick for a latency-sensitive API.

**Common pitfalls:**

* Applying the rule blindly to memory.
* Setting a request far below real usage "to fit more Pods": the scheduler will believe you, and nodes get overcommitted.

**Go further:** [Resource management – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/manage-resources-containers/)

## ConfigMaps and Secrets

**What it is:** A **ConfigMap** holds non-sensitive configuration as key-value pairs (feature flags, hostnames, a whole config file). A **Secret** has the same shape but is meant for sensitive values (passwords, API keys, tokens), and gets slightly more careful handling by Kubernetes. A Pod consumes either as **environment variables** (`configMapKeyRef`, `secretKeyRef`) or as **files** in a mounted volume.

**Why it matters:** This is the Day 1 rule "configuration outside the image" made concrete: the same image runs in dev and prod, and only the ConfigMap and Secret differ. You change a flag or rotate a key without a rebuild. Day 1 background: [Configuration outside the image](../day-1/concepts.md#configuration-outside-the-image).

**How you'll see it today:** [Step 6, section 2](./step-06-configmaps-secrets.md#2-create-configmap-and-secret) applies `k8s/day-2/log-config-secret.yaml`; [section 3](./step-06-configmaps-secrets.md#3-deploy-v2) injects `PROCESS_NAME` from the ConfigMap and `API_KEY` from the Secret, and [section 4](./step-06-configmaps-secrets.md#4-verification) checks that `/admin` answers `401` without the key and `200` with it.

**Common pitfalls:**

* Putting a secret in a ConfigMap "because it is only a test".
* A reference to a missing ConfigMap or Secret leaves the Pod stuck in `CreateContainerConfigError`: create them before the Deployment.
* A secret printed back by the application (see the security note in [Step 1](./step-01-build-log-service.md#1-the-specification)) defeats the purpose of a Secret.

**Go further:** [ConfigMaps – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/configmap/) · [Secrets – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/secret/)

## Secrets are not encrypted

**What it is:** A Secret's values are stored **Base64-encoded**, which is a format, not protection: `echo c2VjcmV0MTIz | base64 -d` prints the value. By default Secrets sit unencrypted in the cluster's database (etcd, or the backing store in k3s) unless an administrator turns on **encryption at rest**. Access is controlled by RBAC (Day 4): anyone who is allowed to read the Secret can read the value.

**Why it matters:** The word "Secret" invites false confidence. Real protection comes from restricting who can read Secrets, encrypting the store, and above all keeping secret values out of Git. Tools for that: Sealed Secrets and SOPS (encrypt before committing), Vault, and the External Secrets Operator (syncs from an external store such as a cloud secrets manager, so no value lives in Git).

**How you'll see it today:** [Step 6.5](./step-06-configmaps-secrets.md#5-wait-are-secrets-safe) shows `kubectl get secret log-secret -o yaml` and decodes the value in one command.

**Common pitfalls:**

* Committing a Secret manifest to Git. The Base64 value is as good as plain text, and Git history is forever.
* Using `stringData` and assuming it is stored as plain text: it is converted to Base64 on write. It is a convenience, not a security difference.

**Go further:** [Good practices for Kubernetes Secrets – kubernetes.io](https://kubernetes.io/docs/concepts/security/secrets-good-practices/) · [Encrypting confidential data at rest – kubernetes.io](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/)

## Env vars vs mounted files

**What it is:** Configuration reaches a container in two ways. **Environment variables** are copied into the process when the container starts and never change afterwards. **Mounted files** (a ConfigMap or Secret as a volume) are eventually refreshed by the kubelet when the object changes, but the application must re-read them, and a mount using `subPath` is never refreshed.

**Why it matters:** Changing a ConfigMap does not restart anything. If you read configuration from the environment, a changed ConfigMap changes nothing until the Pod is replaced. Choosing between the two is choosing between "simple, restart to apply" and "live reload, but your code has to cope".

**How you'll see it today:** [Step 6.4](./step-06-configmaps-secrets.md#64-a-configmap-change-does-not-restart-anything) patches the ConfigMap and `kubectl exec ... env` still shows `SuperLogger`; `kubectl rollout restart deployment/log-service` makes the new value appear.

**Common pitfalls:**

* Expecting a ConfigMap edit to take effect on running Pods when you used env vars.
* Believing a change "did not work" because the check was made before the restart finished.
* Common fix when configuration must follow a ConfigMap: put a hash of it in the Pod template (Helm charts commonly do this with a checksum annotation; it is a chart convention, not something Helm does automatically) so any change triggers a rollout.

**Go further:** [ConfigMaps: mounted ConfigMaps are updated automatically – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/configmap/#mounted-configmaps-are-updated-automatically)

## Rollouts and revisions

**What it is:** When you change a Deployment's Pod template (new image, new env), it creates a **new ReplicaSet** and shifts Pods from the old to the new gradually: a **rolling update**. The knobs `maxSurge` (how many extra Pods may exist) and `maxUnavailable` (how many may be missing) set the pace; both default to 25%. Each ReplicaSet kept is a **revision**. `kubectl rollout status` waits for completion, `history` lists revisions, `undo` returns to the previous one (as a *new* revision that reuses the old ReplicaSet), and `restart` replaces all Pods with the same template.

**Why it matters:** A rolling update is a safety net: with the default settings and enough replicas, Kubernetes does not remove an old Pod until a new one is Ready (with very few replicas, such as 1 or 2, the surge and unavailable limits round and leave less margin). A bad version stalls instead of causing an outage, and `undo` is a fast, rehearsed way back. This is what makes frequent deployment safe (Day 1: [Deployments and ReplicaSets](../day-1/concepts.md#deployments-and-replicasets)).

**How you'll see it today:** [Step 6.6](./step-06-configmaps-secrets.md#6-rollouts-updating-failing-and-rolling-back-about-20-min) deploys `log-service:v99` (does not exist): the new Pod is `ImagePullBackOff`, the old one keeps serving, `rollout status` times out, and `rollout undo` fixes it.

**Common pitfalls:**

* A stalled rollout does not roll itself back. It waits; someone has to run `undo` (or fix forward).
* `kubectl set image` or `edit` changes the live object but not your YAML. Fix the file in Git and `apply` it.
* Same image tag, new build: nothing triggers a rollout, so use `rollout restart` (see [Getting local images into the cluster](../day-1/concepts.md#getting-local-images-into-the-cluster)).
* Readiness gates the progress of a rollout: a rolling update is only as safe as its readiness probe (next entry).

**Go further:** [Deployments – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/)

## Liveness, readiness and startup probes

**What it is:** Three questions Kubernetes can ask your container. **Liveness**: "are you stuck?" On failure the kubelet **restarts** the container. **Readiness**: "can you serve traffic right now?" On failure the Pod stays running but its address is removed from the Service's EndpointSlice, so it gets no traffic. **Startup**: "have you finished starting?" While it has not succeeded, the other two are held back, which protects slow-booting applications from being killed by an impatient liveness probe. A probe can be an HTTP GET, a TCP connect, a gRPC call or a command.

**Why it matters:** Kubernetes can see that a process exists, not that it works. Probes teach it the difference, so that deadlocked containers get restarted and overloaded or warming-up ones get traffic taken away. The cost is that a *wrong* probe is worse than none.

**How you'll see it today:** [Step 7.2](./step-07-health-probes.md#2-liveness-and-readiness-probes) wires `/healthz` (liveness) and `/readyz` (readiness) in `k8s/day-2/log-service-v3.yaml`. [7.3.1](./step-07-health-probes.md#31-readiness-running-but-no-traffic) makes one Pod unready (`READY 0/1`, `RESTARTS 0`, its endpoint is marked `ready: false` in the EndpointSlice, so the Service stops sending it traffic); [7.3.2](./step-07-health-probes.md#32-liveness-kubernetes-restarts-the-container) breaks it and the `RESTARTS` count goes up. Startup probes are not used in the lab; the slides show them. Day 1 background: [Services and EndpointSlices](../day-1/concepts.md#services-and-endpointslices).

**Common pitfalls:**

* **Liveness must not check dependencies.** If `/healthz` calls the database, a database hiccup fails every Pod at once, Kubernetes restarts them all, and a small outage becomes a restart storm. Liveness asks only "is *this process* stuck?". Dependencies belong in readiness, and even there with care.
* No readiness probe means a Pod receives traffic the moment its container starts, including during a rolling update.
* A liveness probe that is too aggressive (short timeout, high load) kills healthy but slow containers. Use a startup probe or a larger `initialDelaySeconds` instead.

**Go further:** [Liveness, readiness and startup probes – kubernetes.io](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)

## PID 1, SIGTERM and graceful shutdown

**What it is:** When Kubernetes stops a Pod (rollout, scale-down, `kubectl delete`, node drain), it sends `SIGTERM` to the main process of each container, waits up to the **termination grace period** (30 seconds by default), then sends `SIGKILL`, which cannot be caught. In a container the main process is **PID 1**, and the Linux kernel gives PID 1 no default signal handlers: if your code does not handle `SIGTERM`, the signal is ignored. A **graceful shutdown** handler stops accepting new connections, finishes in-flight requests and exits.

**Why it matters:** Without a handler every Pod waits the full 30 seconds in `Terminating` and is then killed mid-request, which makes rollouts slow and drops requests. It is also why the course runs `node server.js` directly (a shell or `npm start` as PID 1 would not forward the signal).

**How you'll see it today:** The "Bonus: shutting down cleanly" at the end of [Step 7](./step-07-health-probes.md#bonus-shutting-down-cleanly), and the `process.on("SIGTERM", ...)` block at the end of `services/day-2/log-service-step-07/server.js`. In [Step 4](./step-04-executing-commands.md#interactive-shell), `ps aux` shows `node server.js` as PID 1.

**Common pitfalls:**

* `CMD npm start` or a shell wrapper as PID 1: the signal reaches the wrapper, not your app.
* Handling `SIGTERM` but leaving keep-alive connections open, so the server never closes.
* Long requests with the default 30 seconds grace period. Tune `terminationGracePeriodSeconds` if you need more.

**Go further:** [Pod lifecycle: termination of Pods – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/pod-lifecycle/#pod-termination)

## The scheduler and node affinity

**What it is:** The **scheduler** picks a node for each new Pod: first it **filters** out nodes that cannot host it (not enough unreserved CPU or memory, free ports missing, taints it does not tolerate, affinity rules it does not match), then it **scores** the rest. You steer it with labels on nodes. The simplest tool is `nodeSelector` (an exact label match). **Node affinity** is the richer version, with operators such as `In`, and a **required** (hard) or **preferred** (soft) rule. The long name `requiredDuringSchedulingIgnoredDuringExecution` means: enforced when placing, ignored for Pods already running.

**Why it matters:** Not all nodes are equal (GPUs, fast disks, a region, a cost tier). Affinity expresses "this workload belongs on that kind of node". Because it is attraction by label, the node must carry the label: a misspelt label leaves the Pod `Pending`.

**How you'll see it today:** [Step 8.0](./step-08-scheduling.md#0-preparation-clean-slate) labels `k3d-day2-agent-1` with `hardware=high-cpu`; [Step 8.1](./step-08-scheduling.md#1-node-affinity-attraction) applies `prime-numbers-affinity.yaml` and `kubectl get pods -o wide` shows it always lands on that node. `kubectl describe pod` shows the scheduler's reasoning for a Pod it cannot place.

**Common pitfalls:**

* `IgnoredDuringExecution`: removing the label later does not evict the Pod.
* Over-constraining: every hard rule shrinks the set of valid nodes.
* Requests count at scheduling time: a Pod with big requests may not fit anywhere ([Requests and limits](#requests-and-limits)).

**Go further:** [Assigning Pods to Nodes – kubernetes.io](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/)

## Taints and tolerations

**What it is:** A **taint** on a node repels Pods; a **toleration** on a Pod lets it ignore a matching taint. Together: "this node is reserved, unless you carry the ticket". The effect decides how strict it is: `NoSchedule` (do not place new Pods), `PreferNoSchedule` (try not to), `NoExecute` (also evict running Pods that do not tolerate it). Affinity attracts Pods to nodes; taints repel them, from the node's side.

**Why it matters:** Taints reserve nodes for special workloads (GPUs, system components, one team) and mark nodes under maintenance. Kubernetes itself uses them, for example for unreachable or not-ready nodes.

**How you'll see it today:** [Step 8.2](./step-08-scheduling.md#2-taints--tolerations-repulsion) runs `kubectl taint node k3d-day2-agent-1 reserved=true:NoSchedule`, and none of the new `log-service` replicas land there, while the `prime-numbers` Pod already on the node keeps running. The trailing minus in `kubectl taint node ... reserved-` removes it.

**Common pitfalls:**

* A toleration only *allows* a Pod on the tainted node, it does not *attract* it there. Combine it with node affinity to reserve a node for a workload.
* `NoSchedule` does not affect Pods already running; `NoExecute` does.
* Forgetting to remove a lab taint: the node silently stays unusable (the Step 8 checkpoint checks this).

**Go further:** [Taints and Tolerations – kubernetes.io](https://kubernetes.io/docs/concepts/scheduling-eviction/taint-and-toleration/)

## Pod anti-affinity and the rolling-update deadlock

**What it is:** **Pod anti-affinity** says "do not place me where a Pod with this label already is". The `topologyKey` defines what "where" means: `kubernetes.io/hostname` is one node, a zone label would be one availability zone. With the rule `app=log-service` and `kubernetes.io/hostname`, no two replicas share a node, so losing one node loses at most one replica. It is the classic tool for high availability.

**Why it matters:** Replicas on one machine give you scaling but not availability. The cost is that a **required** rule is a hard constraint, and hard constraints collide. In the lab, 3 replicas must be on 3 different nodes, but one node is tainted: the third Pod stays `Pending` with `FailedScheduling ... untolerated taint(s) ... didn't match pod anti-affinity rules`. Another trap: during a rolling update the old Pods still count as neighbours, so a Deployment that already fills every node cannot create a new Pod and the update stalls (a `maxSurge` Pod has nowhere to go).

**How you'll see it today:** [Step 8.3](./step-08-scheduling.md#3-pod-anti-affinity-social-distancing) asks you to predict, then shows the `Pending` replica and the scheduler event. The exercise gives the Pod a toleration, and works around the rolling-update stall by scaling to 0 and back.

**Common pitfalls:**

* Required anti-affinity with as many replicas as nodes leaves no room for rolling updates or for a node failure. Use `preferredDuringScheduling...` when "usually spread" is enough, or keep spare nodes.
* Reading `Pending` as a cluster fault. The scheduler tells you exactly why in the Pod's events.

**Go further:** [Assigning Pods to Nodes: inter-pod affinity and anti-affinity – kubernetes.io](https://kubernetes.io/docs/concepts/scheduling-eviction/assign-pod-node/#inter-pod-affinity-and-anti-affinity)

## Topology spread constraints

**What it is:** `topologySpreadConstraints` spread a Deployment's replicas across a topology (nodes, zones) with a tolerated difference called `maxSkew`. The field `whenUnsatisfiable` chooses the behaviour: `DoNotSchedule` (hard) or `ScheduleAnyway` (soft, "spread as best you can").

**Why it matters:** It states the real goal ("keep replicas balanced across failure domains") instead of the blunt "never two on the same node" of required anti-affinity. With `ScheduleAnyway` you never get a Pod stuck `Pending` just because the cluster is crowded, and you can express "at most one more in a zone than in any other".

**How you'll see it today:** Only as a pointer: the "Beyond the course" note at the end of [Step 8.3](./step-08-scheduling.md#exercise-5-minutes-give-the-pod-a-ticket). It is not used in a lab. Try it as an extension: replace the anti-affinity block in `log-service-antiaffinity.yaml` with a constraint on `kubernetes.io/hostname` and scale to 5.

**Common pitfalls:**

* Hard `DoNotSchedule` constraints can still leave Pods `Pending`, like anti-affinity.
* It only counts Pods matching `labelSelector`; a wrong selector means no spreading.

**Go further:** [Pod Topology Spread Constraints – kubernetes.io](https://kubernetes.io/docs/concepts/scheduling-eviction/topology-spread-constraints/)

## Helm: charts, releases and values

**What it is:** Helm is a package manager for Kubernetes. A **chart** is a package of templated YAML. A **release** is one installed instance of a chart in a cluster (`my-db`), with its own history. **Values** are the settings that fill the templates, from the chart's defaults, a values file or `--set`. `helm install` creates a release, `helm upgrade` changes it (Helm computes the diff and patches the objects), `helm rollback` returns to an earlier revision and `helm uninstall` removes what the release created. Charts live in **repositories**, or in an **OCI registry** (the same kind of registry that stores container images), for example `helm install my-db oci://registry.example.com/charts/redis --version X`.

**Why it matters:** Real applications need dozens of objects (StatefulSet, Services, ConfigMaps, Secrets). Helm lets you install, parametrise, upgrade and roll back such a bundle as a unit. It is only text templating: `helm template` shows the plain YAML that goes to the API server. Days 3 and 4 install their monitoring tools this way, with exact instructions.

**How you'll see it today (optional step):** [Step 9](./step-09-helm.md#1-hands-on-installing-redis) installs a Redis chart from an OCI registry as release `my-db` with `--version` pinned; [Step 9.4](./step-09-helm.md#4-customizing-the-release) upgrades with `--set` values and reads `helm history`; [Step 9.5](./step-09-helm.md#5-templating-under-the-hood) renders the templates with `helm template`.

**Common pitfalls:**

* Installing without `--version`: the chart (and the image inside) can change under you.
* `--reuse-values` keeps old values but can hide new chart defaults after an upgrade. Prefer an explicit values file in Git.
* Helm does not know about objects you created with `kubectl` (such as the `redis-client` Pod), so `helm uninstall` leaves them.
* PersistentVolumeClaims created by a chart survive `helm uninstall`.

**Go further:** [Using Helm – helm.sh](https://helm.sh/docs/intro/using_helm/) · [OCI-based registries – helm.sh](https://helm.sh/docs/topics/registries/)

## Supply chain: pinning and the Bitnami change

**What it is:** Everything you deploy (images, charts, base images) comes from somebody else's registry, and you depend on their decisions. In August 2025 Bitnami's owner announced that the free public catalog would shrink: versioned images moved to a frozen `bitnamilegacy` repository with no updates or security fixes, and the public repository kept only `latest` tags. Deployments that had worked for years began to fail with `ImagePullBackOff`, or silently kept running unpatched images.

**Why it matters:** It was not a bug or an attack, only a publisher changing its terms. The defence is the same: **pin** exact chart and image versions (and a **digest** for critical images), and keep a copy you control, such as a mirror in your own registry. This is why every third-party image and chart in this course has an exact version. Day 1 background: [Tags vs digests](../day-1/concepts.md#tags-vs-digests).

**How you'll see it today:** The case study in [Step 9.1](./step-09-helm.md#1-hands-on-installing-redis): chart pinned with `--version 28.3.20` and the Redis image pinned with `image.digest=sha256:...`. Every manifest of the course uses a pinned tag such as `busybox:1.38` or `curlimages/curl:8.24.0`.

**Common pitfalls:**

* Believing `latest` or an unpinned chart is "the up-to-date one": it is whatever the publisher decides tomorrow.
* Pinning without a plan to update. A pinned version stops getting fixes unless someone bumps it deliberately.
* Treating a tag as immutable. A tag can be moved; a digest cannot.

**Go further:** [Images: image names and digests – kubernetes.io](https://kubernetes.io/docs/concepts/containers/images/#image-names) · [Helm provenance and integrity – helm.sh](https://helm.sh/docs/topics/provenance/)

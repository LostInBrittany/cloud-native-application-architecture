# Day 4 – Concepts Companion

This page explains, in one place, the ideas you need for the Day 4 hands-on steps. Read it before class, or dip into it when a step uses a word you do not know. It assumes you know the Day 1 to Day 3 basics. Where Day 4 builds on something you already met, the entry links back to the [Day 1](../day-1/concepts.md), [Day 2](../day-2/concepts.md) or [Day 3](../day-3/concepts.md) companion instead of explaining it again.

Each entry follows the same shape: what it is, why it matters, where you will see it today, common pitfalls, and where to go further. The entries come in the order the day uses them: first security (step 1), then scaling and availability (step 2), then access control (step 3), then environments (step 4), then incident response (step 5).

## Table of contents

1. [Defence in depth and blast radius](#defence-in-depth-and-blast-radius)
2. [ServiceAccount tokens and automountServiceAccountToken](#serviceaccount-tokens-and-automountserviceaccounttoken)
3. [securityContext: non-root, read-only filesystem, capabilities](#securitycontext-non-root-read-only-filesystem-capabilities)
4. [Seccomp](#seccomp)
5. [Pod Security Standards and namespace labels](#pod-security-standards-and-namespace-labels)
6. [NetworkPolicy: default deny and enforcement](#networkpolicy-default-deny-and-enforcement)
7. [Writing NetworkPolicies: selectors, both directions, DNS](#writing-networkpolicies-selectors-both-directions-dns)
8. [User namespaces](#user-namespaces)
9. [ValidatingAdmissionPolicy](#validatingadmissionpolicy)
10. [The Horizontal Pod Autoscaler and the metrics pipeline](#the-horizontal-pod-autoscaler-and-the-metrics-pipeline)
11. [HPA formula, tolerance and behaviour policies](#hpa-formula-tolerance-and-behaviour-policies)
12. [In-place pod resize and VPA](#in-place-pod-resize-and-vpa)
13. [Voluntary and involuntary disruptions, and PodDisruptionBudgets](#voluntary-and-involuntary-disruptions-and-poddisruptionbudgets)
14. [Cordon and drain](#cordon-and-drain)
15. [Startup probes for slow starts](#startup-probes-for-slow-starts)
16. [RBAC: ServiceAccount, Role and binding](#rbac-serviceaccount-role-and-binding)
17. [Least privilege and kubectl auth can-i](#least-privilege-and-kubectl-auth-can-i)
18. [Kustomize: base, overlays and patches](#kustomize-base-overlays-and-patches)
19. [Kustomize or Helm](#kustomize-or-helm)
20. [Who owns the replica count](#who-owns-the-replica-count)
21. [Environment promotion](#environment-promotion)
22. [Triage and root cause analysis](#triage-and-root-cause-analysis)
23. [The incident report and the blameless postmortem](#the-incident-report-and-the-blameless-postmortem)

---

## Defence in depth and blast radius

**What it is:** **Defence in depth** means never relying on one protection. You stack several independent layers, so that when one fails (a bug, a mistake, a stolen credential) the next one still limits the damage. The **blast radius** is how much an attacker can reach after they get into one container. Think of a castle: a moat, a wall, a locked door and a guard, not just a single gate.

**Why it matters:** Sooner or later one container will be compromised, through a vulnerable dependency or a leaked secret. Security work is then about "what can they do from here?", not only about keeping them out. In this course the layers are: the container's own restrictions (securityContext, seccomp), what the namespace accepts (Pod Security Standards, admission policies), who may talk to whom (NetworkPolicy), and what the pod may ask the API (RBAC).

**How you'll see it today:** [Step 1](./step-01-security-hardening.md#1-the-attack-surface-of-a-default-pod) starts by showing what a default pod can do (root, writable filesystem, a token for the API) with `kubectl run test-pod --image=busybox:1.37 --rm -it --restart=Never -- sh`. The [step 1 summary](./step-01-security-hardening.md#7-summary--production-security-checklist) is the stacked checklist.

**Common pitfalls:**

* Thinking "RBAC blocks it, so the token does not matter". Permissions change over time; a credential that does not exist cannot be abused.
* Adding one layer and calling it done. Each layer here covers a different failure.

**Go further:** [Security overview for Kubernetes – kubernetes.io](https://kubernetes.io/docs/concepts/security/)

## ServiceAccount tokens and automountServiceAccountToken

**What it is:** Every pod runs as a **ServiceAccount**, an identity inside the cluster. By default Kubernetes mounts a token for that identity into the container, under `/var/run/secrets/kubernetes.io/serviceaccount/` (three files: `token`, `ca.crt`, `namespace`). With that token, a process can call the Kubernetes API. Setting `automountServiceAccountToken: false` in the pod spec stops the mount.

**Why it matters:** Most applications never talk to the Kubernetes API. For them the token is a **latent credential**: harmless while RBAC denies everything, dangerous the day someone grants the `default` ServiceAccount too much. Removing the file removes the option.

**How you'll see it today:** [Step 1, section 1](./step-01-security-hardening.md#1-the-attack-surface-of-a-default-pod) lists the three files and gets a `403 Forbidden` from the API. The hardened manifest [`k8s/day-4/echo-service-hardened.yaml`](../k8s/day-4/echo-service-hardened.yaml) sets `automountServiceAccountToken: false` and the directory is gone (`ls /var/run/secrets/kubernetes.io/serviceaccount/` fails).

**Common pitfalls:**

* Disabling the token on a pod that does need the API (a monitoring agent, an operator). It then fails with authentication errors; that is what the dedicated ServiceAccount of [step 3](./step-03-access-control.md) is for.
* Believing a `403` means "no risk". It means "no permission yet".

**Go further:** [Configure Service Accounts for Pods – kubernetes.io](https://kubernetes.io/docs/tasks/configure-pod-container/configure-service-account/)

## securityContext: non-root, read-only filesystem, capabilities

**What it is:** The `securityContext` field restricts what a container may do on the node. The ones used today:

* `runAsNonRoot: true` and `runAsUser: 1000`: the process is not root (UID 0). Root inside a container is still root on the shared kernel if the container is escaped.
* `readOnlyRootFilesystem: true`: the container cannot write to its own filesystem, so an attacker cannot drop tools or modify binaries. Paths that must be writable (such as `/tmp`) get an `emptyDir` volume.
* `capabilities: drop: [ALL]`: Linux splits the powers of root into small units called **capabilities** (bind low ports, change file owners, load modules...). Dropping them all leaves the process with none.
* `allowPrivilegeEscalation: false`: the process cannot gain more privileges than it started with (for example through a setuid binary).

Some settings live on the pod (`runAsUser`, `fsGroup`, `seccompProfile`), others on the container (`capabilities`, `readOnlyRootFilesystem`, `allowPrivilegeEscalation`). See [Containers and isolation](../day-1/concepts.md#containers-and-isolation) for why a container shares the host kernel.

**Why it matters:** These four lines turn "an attacker with a shell" into "an attacker with a shell who cannot write, cannot become root and has no special powers". They cost nothing at runtime.

**How you'll see it today:** [Step 1, section 2](./step-01-security-hardening.md#2-security-context--running-as-non-root) applies [`k8s/day-4/secure-pod.yaml`](../k8s/day-4/secure-pod.yaml), then `kubectl exec secure-pod -- id` shows `uid=1000` and writing to `/` gives `Read-only file system`. [Section 2.3](./step-01-security-hardening.md#23-allow-writes-to-specific-directories) adds the writable volume; [section 3.2](./step-01-security-hardening.md#32-the-hardened-echo-service-deployment) hardens a real service.

**Common pitfalls:**

* A read-only root filesystem breaks applications that write temp files; the fix is an `emptyDir` on `/tmp`, not turning the protection off.
* Setting `runAsNonRoot` on an image whose user is not numeric or does not exist in `/etc/passwd`: set an explicit `runAsUser` (the step shows `I have no name!`, which is fine).
* `fsGroup` only changes the group of mounted volumes, not the image's own files.

**Go further:** [Configure a Security Context for a Pod or Container – kubernetes.io](https://kubernetes.io/docs/tasks/configure-pod-container/security-context/)

## Seccomp

**What it is:** Every request a process makes to the Linux kernel is a **system call** (open a file, create a socket...). **Seccomp** is a kernel filter that lists which system calls a process may use. `seccompProfile: type: RuntimeDefault` applies the default profile of the container runtime, which blocks a few hundred rarely needed and risky calls.

**Why it matters:** A container escape usually goes through a kernel bug reached by an unusual system call. Blocking those calls shrinks the part of the kernel an attacker can touch. It is the cheapest hardening that is rarely noticed by applications.

**How you'll see it today:** The pod-level `seccompProfile` in the hardened echo-service manifest ([step 1, section 3.2](./step-01-security-hardening.md#32-the-hardened-echo-service-deployment)). The `restricted` Pod Security level *requires* it, as you see in the rejection message of [section 4.3](./step-01-security-hardening.md#43-test-deploy-an-insecure-pod).

**Common pitfalls:**

* Forgetting it: `restricted` rejects the pod if it is missing.
* Writing custom profiles (`Localhost`) before you need them. `RuntimeDefault` is the right start.

**Go further:** [Restrict a Container's Syscalls with seccomp – kubernetes.io](https://kubernetes.io/docs/tutorials/security/seccomp/)

## Pod Security Standards and namespace labels

**What it is:** The **Pod Security Standards** are three ready-made policies for pods: **Privileged** (no restriction), **Baseline** (blocks known-bad settings) and **Restricted** (current hardening best practice). They are enforced by a built-in admission controller, **Pod Security Admission**, which you switch on per namespace with labels, using one of three modes: `enforce` (reject the pod), `audit` (record it) and `warn` (print a warning).

```text
kubectl label namespace production \
  pod-security.kubernetes.io/enforce=restricted \
  pod-security.kubernetes.io/warn=restricted
```

**Why it matters:** Security contexts are opt-in: nothing stops a teammate deploying a root container. A namespace label makes the rule the default and puts it where the cluster enforces it, not in a wiki. Namespaces without labels enforce nothing.

**How you'll see it today:** [Step 1, section 4](./step-01-security-hardening.md#4-pod-security-standards-pss): `kubectl describe namespace default` shows no `pod-security.kubernetes.io/*` label, then `production` is labelled `restricted` and applying [`k8s/day-4/insecure-pod.yaml`](../k8s/day-4/insecure-pod.yaml) is rejected with `violates PodSecurity "restricted:latest"` and a list of missing fields. See [Namespaces](../day-2/concepts.md#namespaces) for the namespace idea.

**Common pitfalls:**

* Labelling an existing namespace and expecting running pods to be evicted: the check happens when a pod is created, so only new pods are rejected.
* Starting with `enforce` on a busy namespace. `warn` and `audit` first show what would break.
* A rejected Deployment is accepted by `kubectl apply` (with a warning), and the error appears in the events of its ReplicaSet, because the Pods are created later by the controller.

**Go further:** [Pod Security Standards – kubernetes.io](https://kubernetes.io/docs/concepts/security/pod-security-standards/) · [Pod Security Admission – kubernetes.io](https://kubernetes.io/docs/concepts/security/pod-security-admission/)

## NetworkPolicy: default deny and enforcement

**What it is:** By default every pod can reach every other pod. A **NetworkPolicy** limits that: it selects pods (`podSelector`) and lists which traffic is allowed in (`ingress`) and out (`egress`). The key rule: as soon as a pod is selected by a policy for a direction, **everything not allowed is denied** for that direction. Policies only add allowances, never denials, and when several policies select the same pod their allowances are **added together** (OR). The usual pattern is a **default deny** policy (`podSelector: {}` selects every pod, no rules) followed by small policies that open exactly the doors you need.

A NetworkPolicy is only a declaration. It is enforced by the cluster's network plugin (CNI), and a plugin that does not support policies silently ignores them. k3s ships an embedded policy controller based on **kube-router**, so the k3d clusters of this course really enforce them.

**Why it matters:** Without policies, one compromised pod can scan and call everything in the cluster (**lateral movement**) and send data to the Internet (**exfiltration**). Segmentation is the layer that contains the blast radius.

**How you'll see it today:** [Step 1, section 5.4](./step-01-security-hardening.md#54-lab-lock-down-the-production-namespace): first everything is open, then [`networkpolicy-default-deny.yaml`](../k8s/day-4/networkpolicy-default-deny.yaml) blocks it (the Gateway now returns `502 Bad Gateway`), then [`networkpolicy-allow.yaml`](../k8s/day-4/networkpolicy-allow.yaml) opens four doors. [Section 5.3](./step-01-security-hardening.md#53-does-our-cluster-enforce-them) explains why you must test enforcement.

**Common pitfalls:**

* A policy only filters **new** connections. An established connection (for example Traefik's long-lived one to a backend) keeps working until it is closed, which is why the step restarts the pods to see the effect at once.
* Probes are not affected: they come from the kubelet on the node, so pods stay `Ready` while being unreachable.
* A policy on a cluster whose plugin ignores it looks exactly like no policy. Test it.

**Go further:** [Network Policies – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/network-policies/)

## Writing NetworkPolicies: selectors, both directions, DNS

**What it is:** Three details cause most mistakes.

1. **Selectors inside `from` / `to`.** A `namespaceSelector` and a `podSelector` in the **same list item** are combined with **AND** ("pods labelled X in namespaces labelled Y"). Written as **two items** they are **OR** ("any pod labelled X, or anything in namespace Y"). One dash makes the difference.
2. **Both directions.** A connection needs permission on both ends: the sender's **egress** policy and the receiver's **ingress** policy. Once egress is denied by default, every outgoing path needs its own rule.
3. **DNS.** Names are resolved by CoreDNS in `kube-system`. A default-deny egress also blocks port 53, so no Service name resolves until you allow it (UDP, and TCP for large answers). See [Cluster DNS](../day-1/concepts.md#cluster-dns-and-service-discovery).

```text
  AND (one item)                      OR (two items)
  from:                               from:
    - namespaceSelector: {...}          - namespaceSelector: {...}
      podSelector: {...}                - podSelector: {...}
  "pod P in namespace N"              "any pod in N, or pod P here"
```

**Why it matters:** An OR where you meant AND silently opens far more than intended, and a missing DNS rule produces confusing errors such as `bad address 'echo-service:8080'`, which look like an application bug.

**How you'll see it today:** [Step 1, section 5.4](./step-01-security-hardening.md#54-lab-lock-down-the-production-namespace), "Read them one by one": the Traefik rule (AND of namespace and pod selector, port 8080), the DNS rule, and the `log-service` to `echo-service` pair (an egress policy plus an ingress policy). Step 4 of the lab then proves what is allowed and what is blocked. [Section 5.5](./step-01-security-hardening.md#55-how-policies-combine) covers the OR combination of policies. Labels: [Labels and selectors](../day-1/concepts.md#labels-and-selectors).

**Common pitfalls:**

* Allowing ingress on the receiver and forgetting egress on the sender (or the other way round).
* Selecting the wrong label for the ingress controller: check with `kubectl get pods -n kube-system --show-labels`.
* Forgetting that restricting egress also restricts calls to the Internet; that is the point for exfiltration, but check your dependencies.

**Go further:** [Network Policies, behaviour of to and from selectors – kubernetes.io](https://kubernetes.io/docs/concepts/services-networking/network-policies/#behavior-of-to-and-from-selectors)

## User namespaces

**What it is:** A **user namespace** gives the container its own mapping of user IDs. With `hostUsers: false` in the pod spec, UID 0 ("root") inside the container is mapped by the kernel to a high, unprivileged UID on the node (the step shows `0  510132224  65536` in `/proc/self/uid_map`). Inside, the process still believes it is root; outside, it is nobody.

**Why it matters:** `runAsNonRoot` prevents running as root. User namespaces add protection for the case where you do need root inside the container, or where an escape happens: the escaped process lands on the node as an unprivileged user. It is a layer behind the others, not a replacement. Maturity: user namespaces support is **stable since Kubernetes 1.36**.

**How you'll see it today:** The optional exercise [user namespaces](./step-01-security-hardening.md#optional-for-fast-finishers-user-namespaces) applies [`k8s/day-4/userns-pod.yaml`](../k8s/day-4/userns-pod.yaml) and reads the mapping with `kubectl logs userns-test`.

**Common pitfalls:**

* Treating it as a replacement for non-root and the other settings. Use them together.
* It needs a supporting kernel and container runtime. A cluster that lacks them rejects or fails the pod, so check before relying on it.

**Go further:** [User Namespaces – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/user-namespaces/)

## ValidatingAdmissionPolicy

**What it is:** Every create or update request passes through **admission control** after it is authenticated and before it is stored. A **ValidatingAdmissionPolicy** lets you add your own rule there, written as a **CEL** expression (a small, safe expression language) and run inside the API server, with no webhook service to deploy. It comes in two objects: the **policy** (the rule and what it matches) and a **binding** (where it applies, for example namespaces with a given label, and what to do: `Deny`, `Warn` or `Audit`). Maturity: stable since **Kubernetes 1.30**.

**Why it matters:** Pod Security Standards check security settings but cannot say "no `:latest` images" or "every Deployment needs a team label". A policy turns your own conventions into rules the cluster enforces, and starting with `Warn` shows the impact before you `Deny`. Admission webhooks used to be the only way, and they are a service that can itself go down.

**How you'll see it today:** The optional exercise [a ValidatingAdmissionPolicy](./step-01-security-hardening.md#optional-for-fast-finishers-a-validatingadmissionpolicy) applies [`k8s/day-4/validating-admission-policy.yaml`](../k8s/day-4/validating-admission-policy.yaml), the expression is `object.spec.containers.all(c, c.image.contains(':') && !c.image.endsWith(':latest'))`, and `kubectl run bad --image=busybox:latest -n vap-demo` is denied.

**Common pitfalls:**

* A policy without a binding does nothing.
* Labelling the namespace of this course would block our own `:latest` images (that is why the exercise uses a scratch namespace).
* Admission only checks requests: objects that already exist are not removed.

**Go further:** [Validating Admission Policy – kubernetes.io](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/)

## The Horizontal Pod Autoscaler and the metrics pipeline

**What it is:** The **Horizontal Pod Autoscaler (HPA)** is a controller that changes the `replicas` of a Deployment to follow a metric such as CPU. "Horizontal" means more or fewer pods, not bigger pods. It does not measure anything itself. The **metrics pipeline** is: the kubelet on each node measures container usage, **metrics-server** collects it and exposes it through the Kubernetes API (`metrics.k8s.io`), and the HPA (and `kubectl top`) read it from there. k3s ships metrics-server.

```text
  kubelet (per node) --> metrics-server --> metrics.k8s.io API --> HPA --> Deployment.replicas
        measures             collects            serves              decides       pods added or removed
```

**Why it matters:** A fixed replica count is wrong most of the time: too low in a spike, too high at night. This is the reconciliation loop of [Day 1](../day-1/concepts.md#desired-state-and-the-reconciliation-loop) again: you state a target ("about 200m CPU per pod") and the controller keeps adjusting the count. It only works for **stateless** services ([Horizontal scaling](../day-1/concepts.md#horizontal-scaling-and-statelessness)).

**How you'll see it today:** [Step 2, section 1.3](./step-02-autoscaling-availability.md#13-verify-metrics-server) checks `kubectl get deployment metrics-server -n kube-system` and `kubectl top pods -n production`. [Section 1.5](./step-02-autoscaling-availability.md#15-create-an-hpa) applies [`compute-service-hpa.yaml`](../k8s/day-4/compute-service-hpa.yaml) and watches `kubectl get hpa -n production -w` while `oha` generates load.

**Common pitfalls:**

* `TARGETS` showing `<unknown>`: metrics-server has no data yet (wait 15 to 30 seconds), or the pods have no CPU `requests` (see [requests and limits](../day-2/concepts.md#requests-and-limits)).
* `Utilization` is a percentage of the CPU **request**: with a small request it jumps over 100%. The step uses `AverageValue: 200m` (an absolute number) to stay predictable.
* Load that never ends (or requests that never finish) means the CPU never drops and you never see a scale-down.

**Go further:** [Horizontal Pod Autoscaling – kubernetes.io](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/) · [Resource metrics pipeline – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-cluster/resource-metrics-pipeline/)

## HPA formula, tolerance and behaviour policies

**What it is:** Every 15 seconds the HPA computes

```text
desiredReplicas = ceil( currentReplicas * currentMetric / targetMetric )
```

so 2 pods averaging 250m against a 200m target give `ceil(2 * 250/200) = 3`. Two mechanisms stop it from reacting too fast. The **tolerance** (10% by default): if the ratio is close to 1, nothing changes, which ignores noise. The **`behavior`** section sets how *fast* the HPA may move, with these parts:

* **Policies** (`Percent` or `Pods` per `periodSeconds`) are **ceilings on the change** within a period, not targets. The HPA never goes beyond what the formula asks.
* **`selectPolicy: Max`** picks the most permissive of several ceilings (`Min` the strictest).
* The **stabilization window** (`stabilizationWindowSeconds`) makes the HPA take the highest recommendation of the last N seconds when scaling down, so a short dip in load does not remove pods and then add them again (**flapping**).

**Why it matters:** Scale up fast (customers are waiting) and down slowly (a new spike may come, and starting pods costs time). Without these controls a noisy metric makes replicas oscillate.

**How you'll see it today:** The `behavior` block in [`compute-service-hpa.yaml`](../k8s/day-4/compute-service-hpa.yaml): scale-up window `0` with "+100% or +4 pods, take the Max" (2 pods can jump to 6 in one step), scale-down window `60` with "at most 50% per 15 s". [Step 2, section 1.5](./step-02-autoscaling-availability.md#15-create-an-hpa) walks through both with examples, and [section 1.6](./step-02-autoscaling-availability.md#16-test-load-based-scaling) shows the real scale-down after the load ends. Check events with `kubectl describe hpa compute-service-hpa -n production`.

**Common pitfalls:**

* Reading a policy as a goal ("it will add 4 pods"). It is only the speed limit.
* A target so low that normal noise triggers constant scaling.
* Expecting an instant scale-down: metrics lag, then the stabilization window applies, then the percent policy. The step measured about 2 minutes.

**Go further:** [HPA algorithm details – kubernetes.io](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/#algorithm-details) · [Configurable scaling behavior – kubernetes.io](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/#configurable-scaling-behavior)

## In-place pod resize and VPA

**What it is:** The HPA changes how many pods you have. **Vertical scaling** changes how big each pod is (its CPU and memory `requests` and `limits`). Historically that meant recreating the pod. With **in-place pod resize**, you patch the running pod through its `resize` subresource and the container keeps running (no restart for the changed resource in the common case). Maturity: **stable since Kubernetes 1.35**. The **Vertical Pod Autoscaler (VPA)** is the add-on controller that watches real usage and recommends, or applies, better requests. It is not part of core Kubernetes and not installed on k3s.

**Why it matters:** Requests chosen by guessing waste money (too high) or cause throttling and evictions (too low). Measure, then right-size. Resizing in place makes that safe on running workloads. HPA and VPA should not both act on the same metric (CPU) of the same workload.

**How you'll see it today:** The optional [step 2, section 1.7](./step-02-autoscaling-availability.md#17-optional-for-fast-finishers-in-place-pod-resize): `kubectl patch pod $POD -n production --subresource resize --patch ...`, then compare `.spec.containers[0].resources` (what you asked) with `.status.containerStatuses[0].resources` (what the container got) and check `restartCount` stays `0`. Background: [requests and limits](../day-2/concepts.md#requests-and-limits), [CPU throttling vs OOMKill](../day-2/concepts.md#cpu-throttling-vs-oomkill).

**Common pitfalls:**

* The Deployment template still holds the old value: the next rollout recreates pods with it. To make a change permanent, edit the manifest.
* A resize the node has no room for is not applied. Check the pod's status after patching, as the step does.

**Go further:** [Resize CPU and Memory Resources assigned to Containers – kubernetes.io](https://kubernetes.io/docs/tasks/configure-pod-container/resize-container-resources/) · [Vertical Pod Autoscaling – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/autoscaling/vertical-pod-autoscale/)

## Voluntary and involuntary disruptions, and PodDisruptionBudgets

**What it is:** Pods disappear for two kinds of reasons. **Involuntary disruptions** are accidents: a node crashes, the hardware fails, the kernel kills a process for memory. **Voluntary disruptions** are decisions: draining a node for an upgrade, the cluster autoscaler removing a node, a manual `kubectl drain`. A **PodDisruptionBudget (PDB)** protects against the voluntary kind: it states how many pods of an application must stay up (`minAvailable`) or may be down (`maxUnavailable`), as a number or a percentage. The eviction API refuses an eviction that would break the budget.

**Why it matters:** Several replicas do not help if a maintenance operation removes them all at the same moment. A PDB makes the operator and the application agree: "you may disrupt, but one at a time". It cannot prevent crashes, which is why replicas, spreading across nodes and probes still matter.

**How you'll see it today:** [Step 2, section 2](./step-02-autoscaling-availability.md#2-pod-disruption-budgets-pdb) applies [`compute-service-pdb.yaml`](../k8s/day-4/compute-service-pdb.yaml) (`minAvailable: 1`), and `kubectl get pdb -n production` shows `ALLOWED DISRUPTIONS`. [Section 2.3](./step-02-autoscaling-availability.md#23-test-pdb-protection) drains a node and, in the optional [section 2.4](./step-02-autoscaling-availability.md#24-optional-for-fast-finishers-see-the-pdb-block-a-drain), a drain is blocked with `Cannot evict pod as it would violate the pod's disruption budget`. Background: [Pod anti-affinity](../day-2/concepts.md#pod-anti-affinity-and-the-rolling-update-deadlock) and [topology spread](../day-2/concepts.md#topology-spread-constraints) put replicas on different nodes.

**Common pitfalls:**

* `minAvailable` equal to the number of replicas: no pod may ever be evicted, so drains hang forever and maintenance is blocked.
* A PDB on a single-replica Deployment has the same effect.
* Expecting a PDB to help during a node crash. It only governs evictions.

**Go further:** [Specifying a Disruption Budget – kubernetes.io](https://kubernetes.io/docs/tasks/run-application/configure-pdb/) · [Disruptions – kubernetes.io](https://kubernetes.io/docs/concepts/workloads/pods/disruptions/)

## Cordon and drain

**What it is:** **Cordon** marks a node unschedulable: existing pods stay, no new pod is placed there (the status shows `Ready,SchedulingDisabled`). **Drain** cordons the node and then **evicts** its pods, politely, through the eviction API, which respects PDBs and gives pods their termination grace period ([graceful shutdown](../day-2/concepts.md#pid-1-sigterm-and-graceful-shutdown)). **Uncordon** puts the node back in service. Draining does *not* uncordon afterwards.

**Why it matters:** This is how nodes are upgraded and replaced without downtime: drain one node, let the Deployment recreate its pods elsewhere, upgrade, uncordon, repeat. Forgetting to uncordon quietly shrinks your cluster: new pods pile onto the remaining nodes.

**How you'll see it today:** [Step 2, section 2.3](./step-02-autoscaling-availability.md#23-test-pdb-protection) runs `kubectl drain $NODE_TO_DRAIN --ignore-daemonsets --delete-emptydir-data` on an **agent** node and then `kubectl uncordon`. [Section 2.5](./step-02-autoscaling-availability.md#25-understanding-cordon-and-uncordon) explains the states and ends with `kubectl uncordon $(kubectl get nodes -o name)` to leave all three nodes `Ready`.

**Common pitfalls:**

* Draining the server node (`k3d-day4-server-0`): it also runs Traefik, CoreDNS and metrics-server, so the lab would lose routing, DNS and metrics.
* Leaving a node cordoned after the exercise. Check `kubectl get nodes` for `SchedulingDisabled`.
* `--ignore-daemonsets` is needed because DaemonSet pods cannot be evicted elsewhere; `--delete-emptydir-data` accepts that `emptyDir` contents are lost.

**Go further:** [Safely Drain a Node – kubernetes.io](https://kubernetes.io/docs/tasks/administer-cluster/safely-drain-node/)

## Startup probes for slow starts

**What it is:** A **startup probe** answers one question: "has the application finished starting?" Until it succeeds, the kubelet does **not run the liveness and readiness probes**. Once it succeeds it stops, and the other two take over. The time allowed for startup is `failureThreshold * periodSeconds` (here 10 attempts * 5 s = 50 s). Recap of the three kinds: [Liveness, readiness and startup probes](../day-2/concepts.md#liveness-readiness-and-startup-probes).

**Why it matters:** A liveness probe tuned for a running app is too strict for one that needs 30 seconds to load data. It fails during startup, the kubelet kills the container, and the restart begins another 30 seconds of loading: an endless restart loop. The cure is not a long `initialDelaySeconds` on liveness (which delays failure detection forever); it is a separate, patient startup probe.

**How you'll see it today:** [Step 2, section 3](./step-02-autoscaling-availability.md#3-startup-probes-for-slow-starting-applications) deploys [`echo-service-slow-start.yaml`](../k8s/day-4/echo-service-slow-start.yaml), whose app is up but "not initialized" for 30 seconds (`/startup` returns 503 then 200). The pod stays `0/1` with `0` restarts. [Section 3.4](./step-02-autoscaling-availability.md#34-test-it-what-happens-without-startup-probe) removes the probe and you watch `Killing ... failed liveness probe` and a growing `RESTARTS` column.

**Common pitfalls:**

* Budget too small: the pod is killed just before it would have been ready. Measure real startup time and add margin.
* `Startup probe failed` warnings in the events during a healthy start are normal.
* Using one endpoint for everything: the startup and liveness endpoints answer different questions.

**Go further:** [Configure Liveness, Readiness and Startup Probes – kubernetes.io](https://kubernetes.io/docs/tasks/configure-pod-container/configure-liveness-readiness-startup-probes/)

## RBAC: ServiceAccount, Role and binding

**What it is:** **Role-Based Access Control** decides what an identity may do against the Kubernetes API. Three kinds of object:

* **ServiceAccount (who):** the identity of a pod (people authenticate in other ways).
* **Role / ClusterRole (what):** a list of rules, each made of API groups, resources and **verbs** (`get`, `list`, `watch`, `create`, `delete`...). A **Role** lives in one namespace; a **ClusterRole** is cluster-wide (or covers cluster-scoped resources such as Nodes).
* **RoleBinding / ClusterRoleBinding (connection):** attaches a Role to a subject. A RoleBinding grants inside one namespace, a ClusterRoleBinding everywhere.

For example, the ServiceAccount `monitor-sa` is bound by `monitor-binding` to the Role `pod-viewer` (get, list, watch on pods). Nothing is allowed unless a rule says so: RBAC is **deny by default** and rules only add permissions.

**Why it matters:** The token mounted in a pod is the pod's key to the API. If the application is compromised, the attacker holds whatever the ServiceAccount may do. A `cluster-admin` binding on a web app means "one vulnerability = lose the cluster".

**How you'll see it today:** [Step 3, section 1](./step-03-access-control.md#1-the-core-concepts) has the diagram. [Section 2](./step-03-access-control.md#2-practical-exercise-the-unauthorized-spy) shows a pod forbidden to list pods as `system:serviceaccount:default:default`; [section 3.1](./step-03-access-control.md#31-a-dedicated-serviceaccount-a-role-and-a-rolebinding) applies the three objects of [`monitor-sa.yaml`](../k8s/day-4/monitor-sa.yaml). [Section 5](./step-03-access-control.md#5-role-vs-clusterrole) compares Role and ClusterRole.

**Common pitfalls:**

* Reusing the `default` ServiceAccount for everything: one grant then applies to every pod of the namespace.
* Using a ClusterRole when a Role would do. Rule of thumb from the step: a Role, unless you truly need cluster-wide access.
* Granting a verb "just to make it work" (`*`, or `list` on Secrets, which exposes their contents).

**Go further:** [Using RBAC Authorization – kubernetes.io](https://kubernetes.io/docs/reference/access-authn-authz/rbac/) · [Service Accounts – kubernetes.io](https://kubernetes.io/docs/concepts/security/service-accounts/)

## Least privilege and kubectl auth can-i

**What it is:** The **principle of least privilege**: give each identity the minimum it needs, on the narrowest scope, for the shortest time. In RBAC that means a namespaced Role, specific resources (pods, not Secrets), specific verbs (read, not delete), and one ServiceAccount per application. `kubectl auth can-i` asks the API server whether an action is allowed, and `--as` makes it answer for another identity, so you can test permissions without running a pod.

**Why it matters:** Permissions tend to grow and never shrink. A habit of verifying what an identity really can do catches over-grants before an attacker does. It also gives fast feedback while writing a Role: no need to deploy, exec and read a `403`.

**How you'll see it today:** [Step 3, section 3.2](./step-03-access-control.md#32-ask-the-api-before-testing): `kubectl auth can-i list pods --as=system:serviceaccount:default:monitor-sa` gives `yes`, `delete pods` and `get secrets` give `no`, and `kubectl auth can-i --list --as=...` prints everything allowed. The [production checklist](./step-03-access-control.md#6-summary) closes the step. This pairs with removing the token in [step 1](./step-01-security-hardening.md#1-the-attack-surface-of-a-default-pod).

**Common pitfalls:**

* Testing as yourself (a cluster admin): everything says `yes`. Use `--as`.
* `can-i --list` also shows a few entries every authenticated identity gets (discovery endpoints, self-review). That is normal.

**Go further:** [Checking API access – kubernetes.io](https://kubernetes.io/docs/reference/access-authn-authz/authorization/#checking-api-access)

## Kustomize: base, overlays and patches

**What it is:** **Kustomize** customizes plain YAML without templates, and is built into `kubectl`. A **base** holds the manifests every environment shares. An **overlay** (one per environment: dev, staging, prod) is a `kustomization.yaml` that points at the base and applies changes: a different `namespace`, other replicas or resources, an image tag, a ConfigMap value. The changes are **patches**: a **JSON patch** (`op: replace` on an exact path) or a **strategic merge patch** (a partial object merged over the base). The motto is "don't template, patch": the base stays valid YAML you can apply as is. `namePrefix` can also rename every resource of an overlay.

**Why it matters:** Copying the YAML per environment gives duplication, drift (dev and prod slowly diverge) and bugs fixed in one copy only. With a base, a fix is made once, and each environment differs by a few lines you can review.

**How you'll see it today:** [Step 4](./step-04-multi-environment.md#2-the-solution-kustomize) uses the tree [`k8s/day-4/multi-env/`](../k8s/day-4/multi-env/) (one `base/`, overlays `dev`, `staging`, `prod`). Preview with `kubectl kustomize k8s/day-4/multi-env/overlays/dev` ([section 4.1](./step-04-multi-environment.md#41-preview-the-generated-manifests)), see the change with `kubectl diff -k` ([section 4.3](./step-04-multi-environment.md#43-see-what-would-change-kubectl-diff--k)), deploy with `kubectl apply -k`. The `namePrefix` alternative is in [section 5.4](./step-04-multi-environment.md#54-name-prefixessuffixes-an-alternative-not-applied-here); here namespaces already separate environments, so names stay the same everywhere.

**Common pitfalls:**

* A patch path that points to the wrong list index (`containers/0`) patches the wrong container silently.
* Overly clever overlays: if you cannot read the diff, nobody else can.
* A Deployment's `spec.selector` is immutable. If a change alters it, delete the Deployment and apply again.

**Go further:** [Declarative Management of Kubernetes Objects Using Kustomize – kubernetes.io](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/)

## Kustomize or Helm

**What it is:** Both solve "same application, different environments", in opposite ways. **Helm** ([Day 2 recap](../day-2/concepts.md#helm-charts-releases-and-values)) is a **package manager with templates**: a chart has placeholders filled from `values.yaml`, and a release is a versioned installation you can upgrade and roll back. **Kustomize** has **no templates**: it patches ready-made YAML. Rule of thumb: Helm to **install software other people publish** (Prometheus, Grafana, as on Day 3), Kustomize to **vary your own manifests** per environment. They combine: Kustomize can post-patch rendered Helm output.

**Why it matters:** Choosing wrongly costs you. Templating your own app invites logic in YAML (`if`, `range`) that is hard to read; patching a third-party chart that changes upstream fights its design.

**How you'll see it today:** Step 4 uses Kustomize for `compute-service`, Day 3 used Helm for the observability stack. The "Key Concepts" and pitfalls of [step 4 section 9](./step-04-multi-environment.md#9-summary--best-practices) summarise Kustomize's side.

**Common pitfalls:**

* Thinking one is "better". They answer different needs.
* Mixing both in a way nobody understands. Pick one place where differences are expressed.

**Go further:** [Helm documentation – helm.sh](https://helm.sh/docs/) · [Kustomize – kubernetes.io](https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/)

## Who owns the replica count

**What it is:** Two controllers can try to set `replicas` of the same Deployment: your manifest (every `kubectl apply`) and the HPA. They do not cooperate. Each writes its own value, so replicas jump back and forth. The rule: **if an HPA manages a Deployment, its manifest must not set `replicas`**, or you do not use an HPA in that environment. Likewise HPA and VPA should not act on the same metric.

**Why it matters:** Each deploy would reset your autoscaler to a fixed number, in the middle of a traffic peak if you are unlucky, and the manifest in Git would no longer describe reality. This is an instance of a general rule: **one owner per field**.

**How you'll see it today:** [Step 4, section 4.4](./step-04-multi-environment.md#44-important-the-hpa-fights-the-overlay): `kubectl diff -k` shows `replicas: 2` live against `5` in the overlay, because the HPA of step 2 owns the live value. The step deletes the HPA first (`kubectl delete hpa compute-service-hpa -n production`); [section 7.2](./step-04-multi-environment.md#72-autoscaling-per-environment) shows the real setup (no `replicas:` where an HPA exists).

**Common pitfalls:**

* Removing `replicas` from the overlay but leaving the HPA out of the overlay: the Deployment then starts at 1.
* Forgetting that the HPA `minReplicas` is also a floor your manifest cannot go below.

**Go further:** [Migrating Deployments to HPA – kubernetes.io](https://kubernetes.io/docs/tasks/run-application/horizontal-pod-autoscale/#migrating-deployments-and-statefulsets-to-horizontal-autoscaling)

## Environment promotion

**What it is:** **Promotion** is moving a change through environments of increasing risk: dev, then staging (as close to production as practical), then production. The same artifact travels: the code image and the manifests are identical, and **configuration** (replicas, resources, hostnames, log level, secrets) is what differs. With Kustomize each environment is an overlay, so promoting means applying the same base change to the next overlay after tests pass. Namespaces separate the environments on a cluster; in real organisations production often has its own cluster.

**Why it matters:** The point of staging is to catch what dev cannot: production-like load, config and data shape. It only works if staging stays close to production; the further they drift, the less a green staging means. Pinned image tags (not `:latest`) in production make "what exactly is running?" answerable and a rollback possible ([Rollouts and revisions](../day-2/concepts.md#rollouts-and-revisions), [Tags vs digests](../day-1/concepts.md#tags-vs-digests)).

**How you'll see it today:** [Step 4, section 6](./step-04-multi-environment.md#6-configmapsecret-promotion-strategy) lists the flow and the per-environment values; [section 8.2](./step-04-multi-environment.md#82-deployment-workflow) is the workflow (`kubectl diff -k`, apply to dev, test, staging, test, production). [Section 5.2](./step-04-multi-environment.md#52-image-tags-per-environment) varies image tags per environment. Secrets: [Secrets are not encrypted](../day-2/concepts.md#secrets-are-not-encrypted).

**Common pitfalls:**

* Dev and prod drifting so far apart that staging stops being representative.
* Secrets of production kept in Git (the step recommends Sealed Secrets or External Secrets Operator for staging and production).
* Two HTTPRoutes claiming the same host and path: Gateway API silently keeps one, hence one hostname per environment.

**Go further:** [Configuration Best Practices – kubernetes.io](https://kubernetes.io/docs/concepts/configuration/overview/)

## Triage and root cause analysis

**What it is:** Incident response in four moves. **Triage:** get the big picture and decide what to look at first (what is down, what is the user impact, what changed recently). **Diagnose:** from each symptom, find the **root cause**, the first thing that, if fixed, makes the symptom disappear, by following the evidence: pod status and `RESTARTS`, `kubectl logs` (and `--previous` for a container that has restarted), the Events in `kubectl describe`, Service endpoints, environment variables, resource usage with `kubectl top`, the termination reason of the last container. **Fix** one thing at a time and verify it. **Verify** with a real request, then under sustained load. Several independent problems can exist at once, and one can hide behind another, so expect to repeat the cycle. The layered workflow is the one of [A debugging methodology](../day-3/concepts.md#a-debugging-methodology).

**Why it matters:** Under stress people guess, change three things at once and lose track of what worked. A fixed method gives a fast, repeatable path, and a **symptom** ("500 errors") is not a **cause** ("the service ran out of what it needs"). Fixing only the symptom gives an outage that returns.

**How you'll see it today:** [Step 5, section 3](./step-05-final-challenge.md#3-your-tasks) gives the phases (triage, root cause, fix, verify) and the hints reveal the checks one by one. Use what you already know: [requests and limits](../day-2/concepts.md#requests-and-limits) and [CPU throttling vs OOMKill](../day-2/concepts.md#cpu-throttling-vs-oomkill) for memory and CPU limits, [probes](../day-2/concepts.md#liveness-readiness-and-startup-probes), [timeouts and deadlines](../day-3/concepts.md#timeouts-and-overall-deadlines) and [retries with backoff and jitter](../day-3/concepts.md#retries-exponential-backoff-and-jitter) for calls between services, and [labels and selectors](../day-1/concepts.md#labels-and-selectors) for Services without endpoints.

**Common pitfalls:**

* Changing several things at once, so you cannot tell which one worked.
* Trusting a fix that you only tested with one request: some problems only appear under load or when you repeat it.
* Declaring victory when the Pods are `Running`. Running is not working: test the real request path.

**Go further:** [Debug running Pods – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-application/debug-running-pod/) · [Debug Services – kubernetes.io](https://kubernetes.io/docs/tasks/debug/debug-application/debug-service/)

## The incident report and the blameless postmortem

**What it is:** An incident ends when the **learning** is written down. A **postmortem** (or incident report) records what happened so the organisation, not just the people present, becomes better. It is **blameless**: it asks "how did the system make this mistake easy?", not "who made it?". People who fear blame hide facts, and the facts are what you need. The usual parts are a **summary** (user impact and current state), a **timeline** (timestamped: when it started, was detected, what was tried, what fixed it), and for each issue the **symptom** (with evidence), **root cause**, **fix** and **prevention**.

**Why it matters:** The prevention line is where reliability is built: a probe, a limit, a validation in CI, an alert, a test. Good prevention is specific to the cause ("a readiness probe that checks the dependency") not generic ("be more careful"). The timeline also exposes your process: how long detection took, which clue you missed.

**How you'll see it today:** [Step 5, section 4](./step-05-final-challenge.md#4-deliverable-the-incident-report) is the deliverable: `incident-report.md` with exactly these parts, graded on issues fixed, quality of root cause and quality of prevention. Take notes with timestamps as you work; writing the timeline afterwards from memory is hard.

**Common pitfalls:**

* Describing symptoms only, or "I restarted it and it worked": that hides the cause.
* Prevention that is a wish and not an action.
* Naming a person as the cause. Name the missing safeguard.

**Go further:** [Postmortem Culture: Learning from Failure – sre.google](https://sre.google/sre-book/postmortem-culture/)

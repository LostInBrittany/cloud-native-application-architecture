# Day 4 – Production Readiness & Final Challenge

## Objectives

At the end of this day, you should be able to:

* Apply **security best practices** to containerized workloads
* Configure **autoscaling** (HPA) and **availability guarantees** (PDB)
* Manage **multi-environment configurations** using Kustomize
* **Debug complex production incidents** using all skills from Days 1-3
* Evaluate when to adopt (or avoid) advanced tools like service mesh
* Identify **next steps** for continued learning and certification

Day 4 is about **putting everything together** and preparing for real-world production operations.

> New to these ideas? Read [concepts.md](./concepts.md) first.

### Concepts you'll meet today

Each one is explained in [concepts.md](./concepts.md):

* [Defence in depth and blast radius](./concepts.md#defence-in-depth-and-blast-radius), [ServiceAccount tokens](./concepts.md#serviceaccount-tokens-and-automountserviceaccounttoken), [securityContext](./concepts.md#securitycontext-non-root-read-only-filesystem-capabilities), [seccomp](./concepts.md#seccomp), [Pod Security Standards and namespace labels](./concepts.md#pod-security-standards-and-namespace-labels)
* [NetworkPolicy: default deny and enforcement](./concepts.md#networkpolicy-default-deny-and-enforcement), [writing NetworkPolicies: selectors, both directions, DNS](./concepts.md#writing-networkpolicies-selectors-both-directions-dns)
* [User namespaces](./concepts.md#user-namespaces), [ValidatingAdmissionPolicy](./concepts.md#validatingadmissionpolicy)
* [The Horizontal Pod Autoscaler and the metrics pipeline](./concepts.md#the-horizontal-pod-autoscaler-and-the-metrics-pipeline), [HPA formula, tolerance and behaviour policies](./concepts.md#hpa-formula-tolerance-and-behaviour-policies), [in-place pod resize and VPA](./concepts.md#in-place-pod-resize-and-vpa)
* [Voluntary and involuntary disruptions, and PodDisruptionBudgets](./concepts.md#voluntary-and-involuntary-disruptions-and-poddisruptionbudgets), [cordon and drain](./concepts.md#cordon-and-drain), [startup probes for slow starts](./concepts.md#startup-probes-for-slow-starts)
* [RBAC: ServiceAccount, Role and binding](./concepts.md#rbac-serviceaccount-role-and-binding), [least privilege and kubectl auth can-i](./concepts.md#least-privilege-and-kubectl-auth-can-i)
* [Kustomize: base, overlays and patches](./concepts.md#kustomize-base-overlays-and-patches), [Kustomize or Helm](./concepts.md#kustomize-or-helm), [who owns the replica count](./concepts.md#who-owns-the-replica-count), [environment promotion](./concepts.md#environment-promotion)
* [Triage and root cause analysis](./concepts.md#triage-and-root-cause-analysis), [the incident report and the blameless postmortem](./concepts.md#the-incident-report-and-the-blameless-postmortem)

---

## Context

In Days 1-3, you learned:

* **Day 1**: Cloud native foundations, containers, Kubernetes basics
* **Day 2**: Kubernetes as a platform, configuration, health probes, scheduling
* **Day 3**: Resilience patterns, observability (Loki, Prometheus, Tempo and Grafana), debugging

Today we bridge the gap between **"it works on my machine"** and **"it runs reliably in production"**.

You will:

* harden your applications for production environments
* manage several environments (dev, staging, production) from one set of manifests
* face a comprehensive production incident that requires everything you've learned

The goal is not to teach every possible tool, but to give you the **mindset and methodology** to operate cloud native systems confidently.

---

## Getting Started – Cluster Setup

### Step 0 – Day 4 Cluster Setup

👉 [Go to Step 0: Day 4 Cluster Setup](./step-00-cluster-setup.md)

**Important:** Start here! Create a fresh `day4` cluster, import the images and verify Gateway API routing before proceeding.

---

## Morning – Production Readiness Patterns

### Step 1 – Security Hardening

👉 [Go to Step 1: Security Hardening](./step-01-security-hardening.md)

**Topics:**
* Non-root containers and read-only filesystems
* Security contexts and Pod Security Standards
* Network policies: a hands-on lab (default deny, then allow Traefik, DNS and one dependency)
* User namespaces and `ValidatingAdmissionPolicy` as native guardrails
* Secret management strategies

**Key Question:**
> What attack surface does my application expose, and how do I minimize it?

---

### Step 2 – Autoscaling & Availability

👉 [Go to Step 2: Autoscaling & Availability](./step-02-autoscaling-availability.md)

**Topics:**
* Horizontal Pod Autoscaler (HPA) hands-on
* Pod Disruption Budgets (PDB)
* Startup probes for slow-starting applications
* Quality of Service (QoS) classes
* In-place pod resize, and VPA as a concept

**Key Question:**
> How do I ensure my service scales with demand and survives cluster maintenance?

---

### Step 3 – Access Control & Least Privilege (RBAC)

👉 [Go to Step 3: Access Control](./step-03-access-control.md)

**Topics:**
* ServiceAccounts as application identity
* Roles vs ClusterRoles (Namespaced vs Global)
* RoleBindings and granting least privilege
* Practical security: Preventing "spy" pods

**Key Question:**
> How do I ensure a compromised application can't take over my cluster?

---

### Step 4 – Multi-Environment Strategy

👉 [Go to Step 4: Multi-Environment Strategy](./step-04-multi-environment.md)

**Topics:**
* Namespace-based environment separation
* Kustomize for environment-specific configuration (one HTTPRoute hostname per environment)
* ConfigMap/Secret promotion patterns
* Cost optimization considerations

**Key Question:**
> How do I manage dev, staging, and prod without duplicating everything?

---

## Afternoon – The Final Challenge

### Step 5 – Production Incident Simulation

👉 [Go to Step 5: The Final Challenge](./step-05-final-challenge.md)

**Scenario:**
It's Friday, 4:47 PM. Your e-commerce platform is down. The CEO is watching. Several things are broken across a five-microservice system and its gateway.

**Your mission:**
1. **Triage** – Identify all issues
2. **Root Cause Analysis** – Understand what's broken and why
3. **Fix** – Repair everything systematically
4. **Verify** – Prove the system is healthy under sustained traffic
5. **Report** – Write an incident report (timeline, root cause, fix and prevention for each issue)

**Skills Required:**
* Everything from Days 1-3
* Systematic debugging methodology
* Kubernetes knowledge (pods, services, probes, resources)
* `kubectl` debugging: logs, events, probes, resource limits

**Expected Duration:** 60-90 minutes (including the incident report). Setup needs a fresh `brokenprod` cluster (about 5 minutes).

**Difficulty:** intermediate (several independent problems, some only visible under load)

This is your **capstone exercise**. No one is holding your hand. Work like you would on a real incident.

---

## End of Day – Retrospective & Next Steps

### Step 6 – What We Didn't Cover (And Why)

👉 [Go to Step 6: What We Didn't Cover](./step-06-what-we-didnt-cover.md)

**Topics:**
* **Service Mesh** (Istio, Linkerd) – When you actually need it
* **Advanced Networking** (Calico, Cilium, eBPF)
* **Operators & Custom Resources** (CRDs)
* **Multi-cluster & Multi-cloud** strategies
* **Serverless on Kubernetes** (Knative)

**Key Message:**
> Not using a tool can be the right architectural decision.

---

### Step 7 – Certification Path & Learning Resources

👉 [Go to Step 7: Certification & Resources](./step-07-certification-path.md)

**Next Steps:**
* **CKAD** (Certified Kubernetes Application Developer) – Best next certification
* **CKA** (Certified Kubernetes Administrator) – For platform/ops roles
* **CKS** (Certified Kubernetes Security Specialist) – Advanced security
* Recommended books, communities, and resources

---

### Step 8 – Final Reflection & Discussion

**Questions to Consider:**

1. What was the hardest part of this module?
2. What surprised you most about cloud native architecture?
3. What would you do differently if you started a new project today?
4. What do you want to learn next?

**Share:**
* Your final challenge experience
* One thing you'll apply immediately
* One thing you'll avoid doing

---

## Day 4 Summary

By the end of Day 4, you should:

* Understand what "production ready" means for Kubernetes workloads
* Know how to secure, scale, and deploy applications reliably
* Be able to debug complex multi-service failures systematically
* Have a clear path for continued learning

Most importantly, you should be able to **reason about architectural trade-offs** and communicate effectively with DevOps, Platform, and SRE teams.

---

## Module Completion

Congratulations on completing the Cloud Native Application Architecture module!

You are not a "Kubernetes expert" after 4 days, and that's okay.

What you **are** now:

* Someone who understands **why** cloud native architectures work (or fail)
* Someone who can **design** reasonable, maintainable distributed systems
* Someone who can **debug** production issues methodically
* Someone who knows **when to use** (and when to avoid) complex tools

The rest is practice, experience, and continued learning.

Good luck in your cloud native journey!

# Step 6 – What We Didn't Cover (And Why)

## Overview

This course gave you a solid foundation in cloud-native architecture, but the ecosystem is vast. This page covers important topics we left out, why we skipped them, and when you should learn them. It is a map of the 2026 landscape, not a to-do list: pick the topics your next project actually needs.

Things you **did** practise in this course, and that are therefore *not* on this page: Pod Security Standards and `securityContext`, RBAC, NetworkPolicies, HPA, PodDisruptionBudgets, Gateway API routing, OpenTelemetry with Tempo, Loki, Prometheus and Grafana, Kustomize, rollouts and readiness probes.

---

## 1. GitOps (Argo CD, Flux)

### What It Is

GitOps is a deployment methodology where Git is the single source of truth for infrastructure and application configuration. Tools like Argo CD and Flux continuously compare your cluster state with a Git repository and reconcile the difference.

```
Developer pushes to Git → Argo CD / Flux detects the change → cluster is reconciled
```

### Why We Didn't Cover It

- **Setup overhead**: needs extra controllers in the cluster, plus a repository layout and access credentials
- **Course focus**: we focused on Kubernetes fundamentals and the manifests themselves (`kubectl apply`, Kustomize)
- **You now have the prerequisite**: the Kustomize overlays from Step 4 are exactly what a GitOps tool would sync

### When to Learn It

- **Multiple environments, multiple teams**, or audit and compliance requirements
- Once you are tired of running `kubectl apply` by hand

**Resources:**
- [Argo CD Getting Started](https://argo-cd.readthedocs.io/en/stable/getting_started/)
- [Flux Documentation](https://fluxcd.io/flux/)

---

## 2. Service Mesh (Istio, Linkerd) and Ambient Mode

### What It Is

A service mesh provides traffic management, security (mTLS), observability and resilience patterns at the infrastructure level, without changing application code.

**Features:**
- Automatic mTLS between services
- Advanced traffic routing (canary, blue-green)
- Automatic telemetry
- Retries, timeouts, circuit breaking

### Sidecars vs sidecar-less

The classic model injects a proxy sidecar into every pod. That costs memory and CPU per pod and couples the mesh lifecycle to your application pods. **Istio ambient mode** removes the sidecars: a per-node component handles the L4 layer (mTLS, basic policy), and an optional per-namespace waypoint proxy adds L7 features only where you need them. Istio documents ambient mode as its sidecar-less data plane.

### Why We Didn't Cover It

- **Learning curve**: proxies, certificates, new failure modes
- **Not always needed**: many applications do not need mesh features
- NetworkPolicies (which we did cover) and Gateway API already give you a lot of traffic control

### Do You Need It?

**You probably don't if:** you have few services, simple HTTP communication, and retries and timeouts live in application code.

**You probably do if:** you need mTLS everywhere for compliance, or platform-level resilience across many teams and services.

**Resources:**
- [Istio Ambient Mode](https://istio.io/latest/docs/ambient/)
- [Linkerd Getting Started](https://linkerd.io/docs/getting-started/)

---

## 3. Secrets Management (Encryption at Rest, Vault, Sealed Secrets, External Secrets)

### What It Is

Tools and settings for storing, accessing and rotating secrets safely.

**Kubernetes Secrets are base64-encoded, not encrypted.** By default, anyone who can read etcd (or its backups) can read them. Encryption at rest must be enabled explicitly by the cluster administrator with an `EncryptionConfiguration` (or, on managed clusters, with the provider's KMS integration). k3s offers a `--secrets-encryption` flag for this.

**HashiCorp Vault:** centralised storage, dynamic secrets, audit logs.
**Sealed Secrets:** encrypt a Secret so it can be stored in Git; only the cluster can decrypt it.
**External Secrets Operator:** sync secrets from an external store (cloud secret manager, Vault) into Kubernetes Secrets.

### Why We Didn't Cover It

- **Operational complexity**: Vault needs its own infrastructure
- **Course scope**: we stayed with Kubernetes primitives

### Quick Comparison

| Feature | Kubernetes Secrets (default) | Sealed Secrets | Vault |
|---------|------------------------------|----------------|-------|
| Encrypted at rest in etcd | Only if `EncryptionConfiguration` / KMS is configured | Encrypted in Git; the resulting Secret is a normal Secret | Yes (in Vault's own storage) |
| Safe to store in Git | No | Yes | N/A |
| Dynamic secrets | No | No | Yes |
| Audit logs | Only via API server audit logging | No | Yes |
| Complexity | Low | Medium | High |

### When to Learn It

- You keep secrets in Git, or share them across teams
- You need rotation, audit logs or compliance

**Resources:**
- [Encrypting Confidential Data at Rest](https://kubernetes.io/docs/tasks/administer-cluster/encrypt-data/)
- [Sealed Secrets](https://github.com/bitnami-labs/sealed-secrets)
- [External Secrets Operator](https://external-secrets.io/)
- [Vault on Kubernetes](https://developer.hashicorp.com/vault/docs/platform/k8s)

---

## 4. Advanced Traffic Management (Gateway API Beyond the Basics)

### What It Is

On Day 3 and Day 4 we used the **Gateway API** (`Gateway` + `HTTPRoute`) on Traefik. It is the successor to Ingress and is the direction the Kubernetes networking SIG is investing in. We only used simple host and path routing.

**What's left to explore:**
- Traffic splitting with weighted `backendRefs` (canary releases)
- Header-based routing, redirects and rewrites
- `GRPCRoute`, TLS termination and `ReferenceGrant` for cross-namespace references
- Role-oriented design: platform teams own `Gateway`, application teams own `HTTPRoute`
- Choosing a different implementation (Envoy Gateway, Cilium, Istio, NGINX Gateway Fabric, and others)

The older **Ingress** API still works, but it is frozen as a feature, and the widely used `ingress-nginx` controller was retired by the Kubernetes project in March 2026 (no further releases or security fixes). See [Ingress NGINX Retirement: What You Need to Know](https://kubernetes.io/blog/2025/11/11/ingress-nginx-retirement/).

### Why We Didn't Cover It

- A single implementation (Traefik) was enough to learn the model
- Advanced features differ between implementations

**Resources:**
- [Gateway API Documentation](https://gateway-api.sigs.k8s.io/)
- [Gateway API implementations](https://gateway-api.sigs.k8s.io/implementations/)
- [Ingress to Gateway API migration guide](https://gateway-api.sigs.k8s.io/guides/migrating-from-ingress/)

---

## 5. Stateful Applications (StatefulSets, Operators)

### What It Is

**StatefulSets:** for applications that need stable network identity and persistent storage (databases, message queues).

**Operators:** custom controllers that automate complex application management (for example a PostgreSQL operator).

### Why We Didn't Cover It

- Stateful apps are much harder than stateless ones
- Requires PersistentVolumes, StorageClasses, backups and upgrade strategies
- Writing operators means writing controllers (usually in Go)

### Stateless vs Stateful

| Aspect | Stateless (Deployment) | Stateful (StatefulSet) |
|--------|------------------------|------------------------|
| Pod identity | Random names | Stable names (app-0, app-1) |
| Storage | Ephemeral | Persistent |
| Scaling | Easy | Complex |
| Use case | Web apps, APIs | Databases, queues |

**Resources:**
- [StatefulSets Documentation](https://kubernetes.io/docs/concepts/workloads/controllers/statefulset/)
- [Operator Pattern](https://kubernetes.io/docs/concepts/extend-kubernetes/operator/)

---

## 6. Multi-Cluster

### What It Is

Running several Kubernetes clusters and managing them together, for geographic distribution, disaster recovery, blast-radius reduction or data residency.

### Why We Didn't Cover It

- Networking and service discovery across clusters are hard
- It costs real infrastructure
- Master a single cluster first

### Where to Look

- **KubeFed** (Kubernetes Federation v2) is **archived** and no longer maintained. Don't start a new project with it. It is kept here only so you recognise the name.
- **Multi-Cluster Services (MCS API)** is the Kubernetes-native direction for exporting and importing Services across clusters. It is specified in KEP-1645.
- Many teams use a GitOps tool or a fleet manager to apply the same configuration to several clusters, plus a multi-cluster-capable CNI or mesh for connectivity.

**Resources:**
- [KEP-1645: Multi-Cluster Services API](https://github.com/kubernetes/enhancements/tree/master/keps/sig-multicluster/1645-multi-cluster-services-api)
- [KubeFed (archived)](https://github.com/kubernetes-sigs/kubefed)

---

## 7. Advanced Observability (Profiling, eBPF, Cilium and Hubble)

### What We Covered

- Metrics (Prometheus)
- Logs (Loki)
- Traces (Tempo, with OpenTelemetry instrumentation)
- Dashboards (Grafana)

### What We Didn't Cover

**Continuous profiling:** CPU and memory profiles in production, with tools such as Grafana Pyroscope and Parca.

**Advanced tracing:** sampling strategies, trace-based alerting, exemplars (linking metrics to traces).

**eBPF-based networking and observability:** eBPF lets programs run safely inside the Linux kernel. **Cilium** uses it as a CNI (networking, NetworkPolicy enforcement, and more), and **Hubble** gives you flow-level visibility of who talks to whom, without changing the application. Our k3s cluster used its default networking, so we did not install Cilium.

### Why We Didn't Cover It

- It builds on the stack you learned
- Most teams don't need it initially
- eBPF needs kernel and CNI knowledge

**Resources:**
- [Grafana Pyroscope](https://grafana.com/oss/pyroscope/)
- [Cilium Documentation](https://docs.cilium.io/)
- [Hubble](https://docs.cilium.io/en/stable/overview/intro/#what-is-hubble)
- [Parca](https://www.parca.dev/)

---

## 8. CI/CD Pipelines

### What It Is

Automated build, test and deployment pipelines. Common tools: GitHub Actions, GitLab CI, Jenkins, and the Kubernetes-native Tekton.

### Why We Didn't Cover It

- Every organisation uses different tools
- You already know how to build and deploy manually, which is what a pipeline automates

### What a Pipeline Looks Like

```yaml
# GitHub Actions example
name: Deploy
on: push
jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t myapp .
      - run: kubectl apply -f k8s/
```

(Pin to a current major version of each action, and check the action's releases page. In a real pipeline you would also push the image to a registry and authenticate to the cluster.)

**Resources:**
- [GitHub Actions Documentation](https://docs.github.com/en/actions)
- [Tekton Documentation](https://tekton.dev/)

---

## 9. Supply Chain Security and Policy

### What We Covered

- Pod Security Standards and `securityContext` (non-root, read-only root filesystem, dropped capabilities, seccomp)
- RBAC and ServiceAccounts
- NetworkPolicies (default deny plus explicit allow)
- User namespaces and ValidatingAdmissionPolicy (introduced as concepts)

### What We Didn't Cover

**Supply chain security:**
- **SBOM** (Software Bill of Materials): a list of what is inside an image, generated with tools such as Syft
- **Sigstore / cosign**: sign images and verify signatures before admission
- **Image scanning**: Trivy, Grype, in CI/CD

**Policy engines:**
- **ValidatingAdmissionPolicy** is built into Kubernetes and uses CEL expressions (we saw a small example)
- **Kyverno** and **OPA Gatekeeper** add richer policies: mutate, generate, verify image signatures, report on violations

**Runtime security:** Falco, AppArmor, SELinux.

### Why We Didn't Cover It

- Security is a very large topic, and we prioritised the cluster-level controls you can try in a lab
- Supply chain tooling lives mostly in CI/CD, which we did not cover

### When to Learn It

- Before production, and whenever compliance requires proof of what you run

**Resources:**
- [Pod Security Standards](https://kubernetes.io/docs/concepts/security/pod-security-standards/)
- [ValidatingAdmissionPolicy](https://kubernetes.io/docs/reference/access-authn-authz/validating-admission-policy/)
- [Kyverno](https://kyverno.io/)
- [Sigstore](https://www.sigstore.dev/)
- [Trivy](https://trivy.dev/)
- [Falco](https://falco.org/)

---

## 10. AI and LLM Workloads on Kubernetes

### What It Is

Kubernetes is increasingly the platform for running model training and inference. This is a fast-moving area, so treat the names below as starting points and check each project's documentation.

- **Dynamic Resource Allocation (DRA):** the Kubernetes API for requesting and sharing devices such as GPUs, instead of the older fixed "device plugin" counts
- **KServe** and **vLLM:** model serving; vLLM is a popular inference engine, KServe a Kubernetes-native serving layer
- **Gateway API Inference Extension:** extends Gateway API with model-aware routing for inference traffic
- **Kueue:** job queueing and quota management for batch and AI workloads
- **Kubernetes AI Conformance:** a CNCF programme that certifies *platforms* (not people) for AI workloads

### Why We Didn't Cover It

- Needs GPUs or large models, which a laptop cluster cannot provide
- The ecosystem changes quickly

**Resources:**
- [Dynamic Resource Allocation](https://kubernetes.io/docs/concepts/scheduling-eviction/dynamic-resource-allocation/)
- [KServe](https://kserve.github.io/website/)
- [vLLM](https://docs.vllm.ai/)
- [Gateway API Inference Extension](https://gateway-api-inference-extension.sigs.k8s.io/)
- [Kueue](https://kueue.sigs.k8s.io/)
- [CNCF Kubernetes AI Conformance](https://github.com/cncf/k8s-ai-conformance)

---

## 11. Platform Engineering (Backstage, Crossplane)

### What It Is

Platform engineering builds an internal developer platform (IDP): self-service golden paths so that application teams don't need to know every Kubernetes detail.

- **Backstage:** a developer portal (service catalogue, templates, documentation)
- **Crossplane:** manage cloud and infrastructure resources through Kubernetes APIs, and compose them into your own platform APIs

### Why We Didn't Cover It

- It assumes you already know what is being abstracted. This course gave you that knowledge.

**Resources:**
- [Backstage](https://backstage.io/docs/overview/what-is-backstage)
- [Crossplane](https://docs.crossplane.io/)
- [CNCF Platforms White Paper](https://tag-app-delivery.cncf.io/whitepapers/platforms/)

---

## 12. WebAssembly and Serverless (SpinKube, Knative)

### What It Is

- **WebAssembly (WASM) workloads:** **SpinKube** runs Spin applications (WASM) on Kubernetes, with very fast startup and small artefacts
- **Serverless on Kubernetes:** **Knative** adds request-driven autoscaling (including scale to zero) and revision-based deployment on top of Kubernetes

### Why We Didn't Cover It

- Both are specialised runtimes that change how you package and scale applications
- Our HPA lab already showed the core scaling idea they build on

**Resources:**
- [SpinKube](https://www.spinkube.dev/)
- [Knative](https://knative.dev/docs/)

---

## 13. Cost Optimisation and FinOps

### What We Covered

- Resource requests and limits
- Right-sizing per environment
- Horizontal Pod Autoscaling
- In-place pod resize (optional demo)

### What We Didn't Cover

- **Cluster autoscaling / node provisioning** (Cluster Autoscaler, Karpenter): add and remove nodes on demand
- **Vertical Pod Autoscaler (VPA)** concepts in depth
- **Spot instances** for interruptible workloads
- **Cost monitoring:** OpenCost, Kubecost

### Why We Didn't Cover It

- Cloud-specific and tied to pricing
- We run on k3d, with no real costs

**Resources:**
- [Cluster Autoscaler](https://github.com/kubernetes/autoscaler/tree/master/cluster-autoscaler)
- [OpenCost](https://www.opencost.io/)

---

## Your Learning Path

### You've Completed (This Course)

1. Kubernetes fundamentals (Pods, Deployments, Services, rollouts, probes)
2. Routing with Gateway API
3. Observability with OpenTelemetry, Tempo, Loki, Prometheus and Grafana
4. Production readiness (health checks, resource limits, `securityContext`, Pod Security Standards)
5. Access control and isolation (RBAC, NetworkPolicies)
6. Autoscaling and availability (HPA, PDB)
7. Multi-environment configuration (Kustomize)

### Next Steps (Suggested Order)

1. **CI/CD pipeline**: automate what you learned (GitHub Actions or GitLab CI)
2. **Secrets management**: encryption at rest, Sealed Secrets or External Secrets Operator
3. **Supply chain and policy**: image scanning, SBOMs, Sigstore, Kyverno
4. **GitOps**: Argo CD or Flux
5. **Advanced observability**: profiling, eBPF and Hubble
6. **Service mesh**: only if you need it (ambient mode lowers the cost)
7. **Specialised topics** (AI workloads, platform engineering, WASM, serverless): when a project calls for them

### Recommended Resources

**Books:**
- "Kubernetes in Action" by Marko Lukša
- "Production Kubernetes" by Josh Rosso, Rich Lander, et al.

**Certifications:** see [Step 7](./step-07-certification-path.md).

**Hands-on:**
- [Kubernetes the Hard Way](https://github.com/kelseyhightower/kubernetes-the-hard-way)
- [Killercoda Kubernetes Scenarios](https://killercoda.com/kubernetes)

---

## Final Thoughts

### What You've Achieved

You can deploy applications to Kubernetes with:
- Observability (metrics, logs, traces)
- Resilience (health checks, autoscaling, PDBs)
- Security (hardened containers, RBAC, NetworkPolicies)
- Multi-environment management (Kustomize)

### What's Next

The topics on this page are **not required** to be productive with Kubernetes. They are specialised tools for specific problems.

**Start simple:**
1. Deploy your application
2. Add observability
3. Harden security
4. Automate with CI/CD
5. Learn advanced topics **when you need them**

**Don't try to learn everything at once.** Master what you've learned, apply it to real projects, and expand when you hit limitations.

---

## Summary

| Topic | Complexity | When to Learn | Priority |
|-------|-----------|---------------|----------|
| CI/CD | Medium | Immediately | Critical |
| Secrets management | Medium | Before prod | High |
| Supply chain and policy | Medium | Before prod | High |
| GitOps | Medium | After CI/CD | High |
| Advanced Gateway API | Low | When routing needs grow | Medium |
| Advanced observability and eBPF | High | After Loki, Prometheus, Tempo and Grafana | Medium |
| StatefulSets and operators | High | When needed | Medium |
| Cost optimisation | Medium | Production | Medium |
| Platform engineering | Medium | When you build for other teams | Medium |
| Service mesh | High | Only if needed | Low |
| Multi-cluster | Very high | Advanced | Low |
| AI workloads, WASM, serverless | Varies | When a project needs them | As needed |

**Congratulations on completing Day 4!**

[Next: Step 7 - Certification Path & Career Growth](./step-07-certification-path.md)

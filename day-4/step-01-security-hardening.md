# Step 1 – Security Hardening for Production

> Background: [defence in depth](./concepts.md#defence-in-depth-and-blast-radius), [securityContext](./concepts.md#securitycontext-non-root-read-only-filesystem-capabilities), [Pod Security Standards](./concepts.md#pod-security-standards-and-namespace-labels), [NetworkPolicy](./concepts.md#networkpolicy-default-deny-and-enforcement), [user namespaces](./concepts.md#user-namespaces), [ValidatingAdmissionPolicy](./concepts.md#validatingadmissionpolicy).

## The Security Reality

In Days 1-3, we focused on **getting things working**. That's the right approach for learning.

But in production, "it works" is not enough. You must also ask:

* **What happens if this container is compromised?**
* **What can an attacker do from inside this pod?**
* **What secrets or credentials are exposed?**

Security in Kubernetes is about **minimizing blast radius** – limiting what an attacker can do if they get in.

Today we apply the **principle of least privilege** to our workloads.

---

## 1. The Attack Surface of a Default Pod

Let's examine what a default pod can do. Deploy a simple test pod:

```bash
kubectl run test-pod --image=busybox:1.37 --rm -it --restart=Never -- sh
```

Once inside, try:

```bash
# Who am I?
whoami
# Result: root (!)

# Can I write to the filesystem?
touch /test-file
# Result: Yes

# What processes can I see?
ps aux
# Result: All processes in the container

# Can I access the Kubernetes API?
ls /var/run/secrets/kubernetes.io/serviceaccount/
# Result: token  ca.crt  namespace (3 files!)
```

**Wait, what are these files?**

Let's look at them more closely:

```bash
# What's in these files?
cat /var/run/secrets/kubernetes.io/serviceaccount/namespace
# Result: default (the namespace this pod runs in)

cat /var/run/secrets/kubernetes.io/serviceaccount/ca.crt | head -n 2
# Result: -----BEGIN CERTIFICATE----- (Kubernetes API certificate)

cat /var/run/secrets/kubernetes.io/serviceaccount/token
# Result: eyJhbGciOiJSUzI1NiIsImtpZCI6Ij... (a JWT token!)
```

**This token is a credential that authenticates this pod to the Kubernetes API.**

Let's see what we can do with it:

```bash
# Set up variables for API access
APISERVER=https://kubernetes.default.svc
TOKEN=$(cat /var/run/secrets/kubernetes.io/serviceaccount/token)
CACERT=/var/run/secrets/kubernetes.io/serviceaccount/ca.crt

# Try to list pods in the cluster
wget --no-check-certificate --header="Authorization: Bearer $TOKEN" \
  -O - $APISERVER/api/v1/namespaces/default/pods 2>&1 | head -n 20
```

**What you'll likely see:**

```
Connecting to kubernetes.default.svc (10.43.0.1:443)
wget: server returned error: HTTP/1.1 403 Forbidden
```

**What does this mean?**

**Good news:** RBAC (Role-Based Access Control) is working – the default service account has no permissions by default.

**Bad news:** The token exists and can authenticate to the API – more on why this is dangerous below.

Exit the pod (type `exit`).

---

### Understanding the Service Account Token Risk

Let's break down what we just observed:

**What happened:**
1. **The token files exist** in `/var/run/secrets/kubernetes.io/serviceaccount/`
2. **We can authenticate to the Kubernetes API** (connection succeeded)
3. **RBAC blocked us with 403 Forbidden** (good default security!)

**So what's the problem if RBAC blocks it?**

The issue is that **the token is a latent credential** waiting to be exploited:

### Scenario 1: Permissions Granted Later

Many tutorials and StackOverflow answers tell you to do this:

```bash
# DON'T DO THIS! (But many people do)
kubectl create clusterrolebinding default-admin \
  --clusterrole=cluster-admin \
  --serviceaccount=default:default
```

Now that same token you just saw would have **full cluster admin rights**. If your app is compromised, attackers can:

* List and read all secrets (including database passwords, API keys)
* Create pods to mine cryptocurrency or exfiltrate data
* Delete production workloads (ransomware-style attacks)
* Pivot to other namespaces and escalate privileges

### Scenario 2: The Token is Already Powerful

In some clusters:
* Shared development clusters often have permissive RBAC
* Legacy clusters may have old ClusterRoleBindings granting broad permissions
* Some operators or tools create service accounts with excessive permissions

**You don't control RBAC.** Someone else might grant permissions to your service account later.

### Scenario 3: Defense in Depth

**Principle of least privilege:** If your application doesn't need Kubernetes API access, why give attackers a credential at all?

Even if RBAC is perfect today:
* Configuration drift happens
* People make mistakes
* Attackers are patient and creative

**Better to remove the attack vector entirely.**

### Real-World Example: Tesla Kubernetes Breach (2018)

Security researchers at RedLock reported the following chain:

1. Attackers found a Kubernetes administration console (the dashboard) **exposed to the internet, with no password**
2. Inside it, they found a pod's secrets, which contained **AWS access credentials** for Tesla's cloud account
3. They used the cluster to run **cryptocurrency miners**, hiding the mining pool behind a CDN and keeping CPU usage low to avoid detection
4. Tesla paid for computing resources it never used, and the credentials gave access to much more than the cluster

**The lesson:** an exposed entry point plus credentials that were too easy to find and too powerful (here cloud credentials; in our example, a service account token) equals compromise. Least privilege, no credentials where they are not needed, and not exposing admin interfaces are the cheap defenses.

---

### Summary: Why This Matters

**What we observed:**
* By default, containers run as **root**
* Filesystems are **writable**
* Service account tokens are **automatically mounted**

**Current state:**
* k3d's RBAC is secure by default (403 Forbidden)
* But the credential still exists
* And it could become powerful if permissions are granted

**Production mindset:**
* Don't rely on RBAC being configured correctly forever
* Remove unnecessary credentials (defense in depth)
* Apply the principle of least privilege

**This is why we'll use `automountServiceAccountToken: false` for production workloads.**

---

## 2. Security Context – Running as Non-Root

The first hardening step: **never run as root**.

### 2.1 A Secure Pod Definition

The manifest `k8s/day-4/secure-pod.yaml` is already in the repo. Read it:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: secure-pod
spec:
  securityContext:
    runAsNonRoot: true      # Enforce non-root
    runAsUser: 1000         # Specific UID
    runAsGroup: 3000        # Specific GID
    fsGroup: 2000           # For volume permissions
  containers:
    - name: app
      image: busybox:1.37
      command: ["sleep", "3600"]
      securityContext:
        allowPrivilegeEscalation: false  # Cannot gain more privileges
        capabilities:
          drop:
            - ALL                         # Drop all Linux capabilities
        readOnlyRootFilesystem: true      # Filesystem is read-only
```

Apply it:

```bash
kubectl apply -f k8s/day-4/secure-pod.yaml
```

### 2.2 Test the Security Constraints

```bash
kubectl exec -it secure-pod -- sh
```

Inside the pod, try:

```bash
# Who am I now?
whoami
# Result: error (no /etc/passwd entry) or "I have no name!" - but NOT root

# What's my UID?
id
# Result: uid=1000 gid=3000

# Can I write to the filesystem?
touch /test-file
# Result: Read-only file system (blocked)

# Can I write to /tmp (typically writable)?
touch /tmp/test
# Result: Read-only file system (blocked - even /tmp!)

# Can I still access Kubernetes API credentials?
ls /var/run/secrets/kubernetes.io/serviceaccount/
# Result: token  ca.crt  namespace (still there!)
```

Exit the pod.

**Important observation:** We've blocked root access and filesystem writes, but the **Kubernetes API token is still mounted**. We'll fix that in the next section.

**This is much better.** But we've created a problem: many applications need to write temporary files.

### 2.3 Allow Writes to Specific Directories

`k8s/day-4/secure-pod-v2.yaml` adds an `emptyDir` volume for temporary files:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: secure-pod-v2
spec:
  securityContext:
    runAsNonRoot: true
    runAsUser: 1000
    runAsGroup: 3000
    fsGroup: 2000
  containers:
    - name: app
      image: busybox:1.37
      command: ["sleep", "3600"]
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop:
            - ALL
        readOnlyRootFilesystem: true
      volumeMounts:
        - name: tmp
          mountPath: /tmp              # Only /tmp is writable
  volumes:
    - name: tmp
      emptyDir: {}                     # Temporary storage (pod lifetime)
```

Apply and test:

```bash
kubectl apply -f k8s/day-4/secure-pod-v2.yaml
kubectl exec -it secure-pod-v2 -- sh

# Inside the pod:
touch /test-file         # Still fails (read-only root)
touch /tmp/works         # Success! (mounted volume)
ls /tmp/
```

**Pattern:** Read-only root filesystem + writable volumes for specific paths.

---

## 3. Applying Security Contexts to Real Services

Let's harden one of our services from Day 3.

We'll use `echo-service-with-otel` from Day 3 as the base. This service already has:
* OpenTelemetry tracing configured
* Prometheus metrics annotations
* Proper environment configuration

Now we'll add **security hardening** on top of that production-ready configuration.

### 3.1 The Hardened Service Is Already Provided

The service code is in `services/day-4/echo-service-hardened`. It is a copy of Day 3's `echo-service-with-otel`, so there is nothing to copy or write: the security hardening happens in the **Kubernetes manifest**, not in the application code. Keeping a separate Day 4 copy gives a clear separation between Day 3 (learning OTel) and Day 4 (learning security).

The image `echo-service-hardened:latest` was built by `scripts/build-all.sh` and imported into the cluster in Step 0. (If you change the code and rebuild it, import it again with `k3d image import echo-service-hardened:latest -c day4` and run `kubectl rollout restart deployment/echo-service`, because `IfNotPresent` never re-pulls a tag it already has.)

Two things from Day 3 are still inside this service, and we neutralise them from the manifest:

* **The chaos monkey.** Day 3's `echo-service` fails 50% of the requests on purpose (to practise retries). The code now reads the failure probability from the `FLAKY_RATE` variable (default `0.5`); we set `FLAKY_RATE=0` so that today's smoke tests are not random.
* **The traces.** Day 4 has no Tempo, so `OTEL_TRACES_EXPORTER` is `none`: the OpenTelemetry variables keep the Day 3 pattern but nothing tries to export spans and fill the logs with errors.

### 3.2 The Hardened echo-service Deployment

Read the manifest `k8s/day-4/echo-service-hardened.yaml`. The `NEW:` comments mark what this step adds on top of Day 3:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: echo-service
  labels:
    app: echo-service
spec:
  replicas: 1
  selector:
    matchLabels:
      app: echo-service
  template:
    metadata:
      labels:
        app: echo-service
      annotations:
        # Prometheus annotations (from Day 3)
        prometheus.io/scrape: "true"
        prometheus.io/port: "8080"
        prometheus.io/path: "/metrics"
    spec:
      # NEW: Pod-level security context
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 2000
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: echo-service
          image: echo-service-hardened:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            # Application config (from Day 3)
            - name: APP_NAME
              value: "echo-service"
            - name: APP_VERSION
              value: "v1"
            - name: PORT
              value: "8080"
            - name: SIMULATE_DELAY_MS
              value: "0"
            # The Day 3 chaos monkey (50% of requests fail) is still in the code: switch it off
            - name: FLAKY_RATE
              value: "0"
            # OpenTelemetry config (from Day 3, env-only: no code, no instrumentation.js)
            - name: OTEL_SERVICE_NAME
              value: "echo-service"
            - name: OTEL_EXPORTER_OTLP_ENDPOINT
              value: "http://tempo.monitoring.svc.cluster.local:4317"
            - name: OTEL_EXPORTER_OTLP_PROTOCOL
              value: "grpc"
            - name: OTEL_TRACES_EXPORTER
              value: "none"  # Day 4 has no Tempo: "otlp" here would only log exporter errors
            - name: OTEL_METRICS_EXPORTER
              value: "none"
            - name: OTEL_LOGS_EXPORTER
              value: "none"
            - name: OTEL_NODE_DISABLED_INSTRUMENTATIONS
              value: "fs"
          # NEW: Container-level security context
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
            readOnlyRootFilesystem: true
          # NEW: Writable volume for temporary files
          volumeMounts:
            - name: tmp
              mountPath: /tmp
          resources:
            requests:
              memory: "32Mi"
              cpu: "50m"
            limits:
              memory: "128Mi"
              cpu: "200m"
          livenessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 5
            periodSeconds: 10
          readinessProbe:
            httpGet:
              path: /healthz
              port: 8080
            initialDelaySeconds: 3
            periodSeconds: 5
      # NEW: Volumes for writable paths
      volumes:
        - name: tmp
          emptyDir: {}
      # NEW: Disable service account token mounting
      automountServiceAccountToken: false
---
apiVersion: v1
kind: Service
metadata:
  name: echo-service
  labels:
    app: echo-service
spec:
  type: ClusterIP
  selector:
    app: echo-service
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

**New Security Features:**
* `seccompProfile: RuntimeDefault` – Limits system calls (defense against kernel exploits)
* `automountServiceAccountToken: false` – **No Kubernetes API access** (disables the automatic token mounting we saw earlier!)
* `readOnlyRootFilesystem: true` – Prevents malware persistence
* `runAsNonRoot: true` – Enforced at pod and container level
* `livenessProbe` / `readinessProbe` – Restart a stuck container, and only send traffic to ready pods

Apply it:

```bash
kubectl apply -f k8s/day-4/echo-service-hardened.yaml
```

Wait for the pod to be ready, then test it through the Gateway. The route `/echo` strips its prefix, so the service's own `/echo` endpoint is reached at `/echo/echo`:

```bash
kubectl rollout status deployment/echo-service
curl localhost:8080/echo/info
curl -X POST localhost:8080/echo/echo -H "Content-Type: application/json" -d '{"test": "message"}'
```

**Verify the token is NOT mounted:**

```bash
kubectl exec -it deployment/echo-service -- sh

# Inside the pod:
ls /var/run/secrets/kubernetes.io/serviceaccount/
# Result: ls: /var/run/secrets/kubernetes.io/serviceaccount/: No such file or directory

# Try to access the API
wget --timeout=2 -O- https://kubernetes.default.svc/api
# Result: an SSL error (the CA certificate is not mounted either) - and there is no token to send anyway
```

**The pod can no longer authenticate to the Kubernetes API.**

Exit the pod.

---

## 4. Pod Security Standards (PSS)

Kubernetes has built-in security policies called **Pod Security Standards**.

There are three levels:

| Level        | Description                                      | Use Case                   |
|--------------|--------------------------------------------------|----------------------------|
| **Privileged** | Unrestricted (no restrictions)                   | System/infrastructure pods |
| **Baseline**   | Minimal restrictions (blocks known bad practices)| Development environments   |
| **Restricted** | Hardened (best practices enforced)               | **Production workloads**   |

### 4.1 Check Current Pod Security Standards

First, let's see what Pod Security Standards are currently enforced in the default namespace:

```bash
kubectl describe namespace default
```

**Expected output:**

```
Name:         default
Labels:       kubernetes.io/metadata.name=default
Annotations:  <none>
Status:       Active

No resource quota.

No LimitRange resource.
```

Notice there are **no `pod-security.kubernetes.io/*` labels**. This means **no Pod Security Standards are enforced** in the default namespace – pods can run with any security configuration, which is why we were able to deploy insecure pods (running as root, writable filesystems, etc.) earlier.

**This is the default behavior for Kubernetes namespaces** - no enforcement unless explicitly configured. Maximum flexibility for development, but not suitable for production.

### 4.2 Enable Pod Security Standards on a Namespace

Now let's create a production namespace with restricted policy:

```bash
kubectl create namespace production

kubectl label namespace production \
  pod-security.kubernetes.io/enforce=restricted \
  pod-security.kubernetes.io/audit=restricted \
  pod-security.kubernetes.io/warn=restricted
```

### 4.3 Test: Deploy an Insecure Pod

Try deploying a pod that runs as root. The manifest `k8s/day-4/insecure-pod.yaml` targets the `production` namespace:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: insecure-pod
  namespace: production
spec:
  containers:
    - name: app
      image: busybox:1.37
      command: ["sleep", "3600"]
```

```bash
kubectl apply -f k8s/day-4/insecure-pod.yaml
```

**Expected result:**
```
Error from server (Forbidden): error when creating "k8s/day-4/insecure-pod.yaml": pods "insecure-pod" is forbidden: violates PodSecurity "restricted:latest": allowPrivilegeEscalation != false (container "app" must set securityContext.allowPrivilegeEscalation=false), unrestricted capabilities (container "app" must set securityContext.capabilities.drop=["ALL"]), runAsNonRoot != true (pod or container "app" must set securityContext.runAsNonRoot=true), seccompProfile (pod or container "app" must set securityContext.seccompProfile.type to "RuntimeDefault" or "Localhost")
```

**The namespace rejected the insecure pod automatically.**

**What this error tells us:**

The Pod Security Standard `restricted` policy is enforcing security requirements. Let's break down each violation:

1. **`allowPrivilegeEscalation != false`**
   - The pod doesn't explicitly prevent privilege escalation
   - Privilege escalation means a process can gain more privileges than its parent process
   - Example: A non-root process could use `setuid` binaries (like `sudo`, `passwd`) to gain root privileges
   - Even if you start as UID 1000, without this protection, malicious code could exploit setuid binaries to become root
   - Fix: Add `securityContext.allowPrivilegeEscalation=false`

2. **`unrestricted capabilities`**
   - The pod hasn't dropped Linux capabilities (could have dangerous permissions)
   - Linux capabilities are fine-grained privileges that break down root's power into discrete units
   - Examples of dangerous capabilities:
     - `CAP_SYS_ADMIN` - Mount filesystems, change namespaces (almost as powerful as root)
     - `CAP_NET_ADMIN` - Modify network settings, sniff traffic
     - `CAP_SYS_PTRACE` - Debug/inspect other processes (steal secrets from memory)
     - `CAP_DAC_OVERRIDE` - Bypass file read/write/execute permissions
   - Fix: Add `securityContext.capabilities.drop=["ALL"]`

3. **`runAsNonRoot != true`**
   - The pod doesn't enforce running as non-root (could run as UID 0)
   - Fix: Add `securityContext.runAsNonRoot=true`

4. **`seccompProfile`**
   - No seccomp profile specified (allows unrestricted system calls)
   - **Seccomp** (Secure Computing Mode) is a Linux kernel feature that filters system calls
   - System calls are how processes interact with the kernel (e.g., `open()`, `read()`, `execve()`, `ptrace()`)
   - Without seccomp, a compromised container can make dangerous system calls:
     - `reboot()` - Crash the entire node
     - `clone()` with specific flags - Create malicious processes
     - `mount()` - Mount filesystems and escape the container
   - The `RuntimeDefault` profile (the container runtime's default filter) blocks the most dangerous syscalls while allowing everything normal applications need
   - Fix: Add `securityContext.seccompProfile.type="RuntimeDefault"`

**This is exactly what we want in production** – the namespace acts as a **security gatekeeper**, preventing insecure workloads from being deployed, even if developers forget to add security contexts.

### 4.4 Deploy the Hardened Services to Production

Our hardened manifests meet the `restricted` profile, so the namespace accepts them. Deploy both hardened services (`log-service` calls `echo-service`, as on Day 3):

```bash
kubectl apply -f k8s/day-4/echo-service-hardened.yaml -n production
kubectl apply -f k8s/day-4/log-service-hardened.yaml -n production
kubectl get pods -n production
```

Both pods should reach `1/1 Running`: no warning, no rejection.

Now expose them. `k8s/day-4/httproute-production.yaml` is a second HTTPRoute, this one in the `production` namespace and attached to the same `web` Gateway (that is what `allowedRoutes.namespaces.from: All` allows). It only answers for the host `production.localhost`:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: production-routes
  namespace: production
spec:
  parentRefs:
    - name: web
      namespace: default
  hostnames:
    - production.localhost
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /echo
      filters:
        - type: URLRewrite
          urlRewrite:
            path:
              type: ReplacePrefixMatch
              replacePrefixMatch: /
      backendRefs:
        - name: echo-service
          port: 8080
    - matches:
        - path:
            type: PathPrefix
            value: /log
      backendRefs:
        - name: log-service
          port: 8080
    - matches:
        - path:
            type: PathPrefix
            value: /compute
      backendRefs:
        - name: compute-service
          port: 8080
```

The `/compute` rule points to a service we deploy in Step 2 (until then, that one rule reports `BackendNotFound`; the other two work).

```bash
kubectl apply -f k8s/day-4/httproute-production.yaml
curl http://production.localhost:8080/echo/info
curl http://production.localhost:8080/log
```

> **If `production.localhost` does not resolve** on your machine, add the header yourself: `curl -H "Host: production.localhost" http://localhost:8080/echo/info`.

---

## 5. Network Policies – Microsegmentation (Hands-On)

By default in Kubernetes, **all pods can talk to all pods**. This is convenient for development but creates security risks in production.

### 5.1 The Problem: Lateral Movement

Imagine an attacker compromises one pod in your cluster (through a vulnerability, leaked credentials, etc.). Without network policies:

- The compromised pod can access **any other pod** in the cluster
- Can scan for databases, APIs, secrets
- Can pivot to other services
- Can exfiltrate data from any accessible service

This is called **lateral movement** – an attacker moving sideways through your infrastructure after initial compromise.

### 5.2 The Solution: Network Policies

Kubernetes **NetworkPolicies** provide microsegmentation – fine-grained control over which pods can communicate.

**Key concepts:**

1. **Default deny**: start by blocking all traffic in the namespace
2. **Explicit allow**: only permit the communication paths you need
3. **Label-based selection**: use pod and namespace labels to say who can talk to whom
4. **Additive**: policies can only allow. When several policies select the same pod, traffic is allowed if **any** of them allows it (OR logic). There is no "deny" rule: denial comes from a pod being selected by a policy that does not allow the traffic

### 5.3 Does Our Cluster Enforce Them?

A NetworkPolicy is only a declaration: something has to enforce it. The network plugin (CNI) of the cluster does that, and a plugin that does not support policies **silently ignores them**. k3s ships an embedded network policy controller (based on kube-router) next to its default network plugin, so **k3d clusters do enforce NetworkPolicies**, and we can try them for real. On managed clusters, check what your plugin supports (Calico and Cilium do, and the major clouds offer enforcement options). And always **test**, as we are about to do.

### 5.4 Lab: Lock Down the `production` Namespace

We have two services in `production`: `echo-service`, and `log-service`, which depends on `echo-service`. Our goals:

* Traffic from the Internet (through Traefik) may reach the services
* `log-service` may call `echo-service`, because it needs it
* **Nothing else**: `echo-service` must not call `log-service`, nor anything else in the cluster, nor the Internet

**Step 1 – Baseline: everything is open.**

A throwaway pod in the `default` namespace can call a service in `production`, and so can the Gateway:

```bash
kubectl run np-test --image=busybox:1.37 --rm -i --restart=Never -- wget -O- -T 3 http://echo-service.production:8080/healthz
# Result: ok

curl http://production.localhost:8080/echo/info
# Result: the JSON of echo-service
```

And `echo-service` can call `log-service`, and the Internet:

```bash
kubectl exec -n production deploy/echo-service -- wget -O- -T 3 http://log-service:8080/healthz
kubectl exec -n production deploy/echo-service -- wget -O- -T 3 http://example.com
# Both answer
```

**Step 2 – Default deny.** The manifest `k8s/day-4/networkpolicy-default-deny.yaml` selects **every pod** of the namespace (`podSelector: {}`) and declares both policy types, without allowing anything:

```yaml
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny-all
  namespace: production
spec:
  podSelector: {}  # Every pod in the namespace
  policyTypes:
    - Ingress
    - Egress
```

```bash
kubectl apply -f k8s/day-4/networkpolicy-default-deny.yaml
```

A NetworkPolicy only filters **new connections**: a connection that is already established keeps working. Traefik keeps connections open to its backends, so right after applying the policy it may still get through. To see the effect immediately, restart the pods (their new IP addresses mean new connections):

```bash
kubectl rollout restart deployment/echo-service deployment/log-service -n production
kubectl rollout status deployment/echo-service -n production
kubectl rollout status deployment/log-service -n production
```

Repeat the tests:

```bash
kubectl run np-test --image=busybox:1.37 --rm -i --restart=Never -- wget -O- -T 3 http://echo-service.production:8080/healthz
# Result: wget: can't connect to remote host ... Connection refused

curl -i http://production.localhost:8080/echo/info
# Result: 502 Bad Gateway (Traefik cannot reach the pod any more)
```

Everything is blocked, **including the Gateway**, and even DNS: `kubectl exec -n production deploy/log-service -- wget -O- -T 3 http://echo-service:8080/healthz` now fails with `bad address 'echo-service:8080'`, because the pod cannot even reach CoreDNS. The pods are still `Running` and `Ready` (the rollout above finished): probes come from the kubelet on the node, and they are not affected.

**Step 3 – Allow what is needed.** `k8s/day-4/networkpolicy-allow.yaml` holds four small policies, one per rule we want:

```yaml
# 1. Traefik (the Gateway implementation, in kube-system) may reach any pod on port 8080
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-ingress-from-traefik
  namespace: production
spec:
  podSelector: {}
  policyTypes:
    - Ingress
  ingress:
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
          podSelector:
            matchLabels:
              app.kubernetes.io/name: traefik
      ports:
        - protocol: TCP
          port: 8080
---
# 2. Every pod may resolve DNS names (CoreDNS runs in kube-system)
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-dns-egress
  namespace: production
spec:
  podSelector: {}
  policyTypes:
    - Egress
  egress:
    - to:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: kube-system
          podSelector:
            matchLabels:
              k8s-app: kube-dns
      ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
---
# 3a. log-service may call echo-service (its dependency): egress side...
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-log-egress-to-echo
  namespace: production
spec:
  podSelector:
    matchLabels:
      app: log-service
  policyTypes:
    - Egress
  egress:
    - to:
        - podSelector:
            matchLabels:
              app: echo-service
      ports:
        - protocol: TCP
          port: 8080
---
# 3b. ...and ingress side: echo-service accepts connections from log-service only
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: allow-echo-ingress-from-log
  namespace: production
spec:
  podSelector:
    matchLabels:
      app: echo-service
  policyTypes:
    - Ingress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app: log-service
      ports:
        - protocol: TCP
          port: 8080
```

Read them one by one:

1. `allow-ingress-from-traefik`: pods labelled `app.kubernetes.io/name=traefik` in the `kube-system` namespace may open connections to our pods on port 8080. A `namespaceSelector` and a `podSelector` **in the same `from` item** are combined with AND (two separate items would be OR: a classic mistake).
2. `allow-dns-egress`: every pod may talk to CoreDNS in `kube-system`, on port 53 (UDP, and TCP for large answers). Without it, no service name resolves.
3. `allow-log-egress-to-echo` and `allow-echo-ingress-from-log`: a connection needs permission on **both ends**. The egress rule lets `log-service` leave towards `echo-service`; the ingress rule lets `echo-service` accept it.

```bash
kubectl apply -f k8s/day-4/networkpolicy-allow.yaml
```

**Step 4 – Verify: allowed and blocked.**

```bash
# Allowed: Traefik -> pods
curl http://production.localhost:8080/echo/info
curl http://production.localhost:8080/log
# Result: both answer (and /log shows that log-service reached echo-service)

# Allowed: log-service -> echo-service
kubectl exec -n production deploy/log-service -- wget -O- -T 3 http://echo-service:8080/healthz
# Result: ok

# Blocked: echo-service -> log-service (lateral movement!)
kubectl exec -n production deploy/echo-service -- wget -O- -T 3 http://log-service:8080/healthz
# Result: wget: can't connect to remote host ... Connection refused

# Blocked: echo-service -> the Internet (data exfiltration!)
kubectl exec -n production deploy/echo-service -- wget -O- -T 3 http://example.com
# Result: wget: can't connect to remote host ... Connection refused

# Blocked: a pod of another namespace -> echo-service
kubectl run np-test --image=busybox:1.37 --rm -i --restart=Never -- wget -O- -T 3 http://echo-service.production:8080/healthz
# Result: wget: can't connect to remote host ... Connection refused
```

We now have the dependency map of our application written as code: a compromised `echo-service` can no longer scan the cluster, reach its neighbours or send data out.

> **These policies stay in place for the rest of Day 4.** Everything we deploy in `production` later (compute-service, the multi-environment overlay) is reached through Traefik on port 8080, which the first policy allows. If you ever need to experiment without them, `kubectl delete networkpolicy --all -n production` removes them.

### 5.5 How Policies Combine

When multiple network policies select the same pod, they combine with **OR** logic: traffic is allowed if it matches **any** policy. That is why we could add the four allow-policies one by one on top of the default deny: each one opens exactly one door.

```
Policy 1: Allow from Traefik
Policy 2: Allow from log-service

Result: echo-service accepts traffic from Traefik OR from log-service
```

### 5.6 Production Best Practices

1. **Start with default deny** – block everything, then explicitly allow
2. **Don't forget DNS** – the first thing that breaks after a default-deny egress policy
3. **Use namespace isolation** – separate environments (dev/staging/prod)
4. **Limit egress** – control what external services pods can reach (exfiltration)
5. **Document your policies** – they are security boundaries, and they describe your architecture
6. **Test them** – a policy that is not enforced looks exactly like one that is

### 5.7 Why This Matters

Network policies are a critical **defense-in-depth** layer:

- **Pod security contexts**: limit what a compromised container can do on its node
- **RBAC**: prevent unauthorized API access
- **Network policies**: prevent lateral movement after compromise

Even if an attacker gets into one pod, network policies contain the blast radius by preventing access to other services.

**Real-world scenario:** In the 2019 Capital One breach, an attacker abused a misconfigured web application firewall (a server-side request forgery) to obtain the cloud credentials of the server's role, and that role could read far more storage than it needed. Least privilege and strict segmentation are exactly the controls that limit this kind of damage.

---

## 6. Secret Management Best Practices

Secrets in Kubernetes are **base64 encoded, NOT encrypted** by default.

### 6.1 What NOT to Do

**Don't hardcode secrets in YAML:**
```yaml
env:
  - name: DB_PASSWORD
    value: "supersecret123"  # VISIBLE IN GIT, VISIBLE IN kubectl describe
```

**Don't commit secrets to Git:**
```bash
kubectl create secret generic db-creds --from-literal=password=secret123
# Then committing the YAML output to Git
```

### 6.2 What TO Do (Basic)

**Use Secrets, reference them, never expose values:**

```yaml
# Create secret (NOT from YAML in Git)
kubectl create secret generic db-creds \
  --from-literal=username=admin \
  --from-literal=password=supersecret123 \
  -n production

# Reference in deployment
env:
  - name: DB_PASSWORD
    valueFrom:
      secretKeyRef:
        name: db-creds
        key: password
```

**Use volume mounts for file-based secrets:**

```yaml
volumeMounts:
  - name: db-creds
    mountPath: /etc/secrets
    readOnly: true
volumes:
  - name: db-creds
    secret:
      secretName: db-creds
```

### 6.3 Production-Grade Solutions (Awareness)

For real production systems, consider:

* **Sealed Secrets** – Encrypt secrets in Git
* **External Secrets Operator** – Sync from AWS Secrets Manager, HashiCorp Vault, etc.
* **SOPS** – Encrypt YAML files with age/PGP

We won't implement these today, but **know they exist**.

---

## 7. Summary – Production Security Checklist

When hardening a Kubernetes workload for production:

- [ ] **Run as non-root** (`runAsNonRoot: true`, explicit `runAsUser`)
- [ ] **Read-only root filesystem** with writable volumes for necessary paths
- [ ] **Drop all capabilities** (`capabilities.drop: [ALL]`)
- [ ] **Disable privilege escalation** (`allowPrivilegeEscalation: false`)
- [ ] **Use seccomp profile** (`seccompProfile.type: RuntimeDefault`)
- [ ] **Don't mount service account tokens** unless needed (`automountServiceAccountToken: false`)
- [ ] **Use user namespaces** (`hostUsers: false`, generally available since Kubernetes 1.36): "root" inside the container is mapped to an unprivileged user on the node, so even a container escape lands as nobody
- [ ] **Apply Pod Security Standards** (`restricted` for production namespaces)
- [ ] **Use Network Policies** (default deny + explicit allow)
- [ ] **Add native guardrails** with a `ValidatingAdmissionPolicy` (rules written in CEL, enforced by the API server, no webhook to run)
- [ ] **Never hardcode secrets** (use Secret resources, consider external secret management)
- [ ] **Set resource limits** (prevents resource exhaustion attacks)

### Optional (for fast finishers): user namespaces

`hostUsers: false` is one line in the pod spec. The manifest `k8s/day-4/userns-pod.yaml` prints the user ID mapping of its container:

```yaml
apiVersion: v1
kind: Pod
metadata:
  name: userns-test
spec:
  hostUsers: false  # Use a user namespace: container root is an unprivileged user on the node
  containers:
    - name: app
      image: busybox:1.37
      command: ["sh", "-c", "cat /proc/self/uid_map; sleep 3600"]
```

```bash
kubectl apply -f k8s/day-4/userns-pod.yaml
kubectl logs userns-test
# Result: something like "0  510132224  65536": container UID 0 is host UID 510132224
kubectl delete pod userns-test
```

### Optional (for fast finishers): a ValidatingAdmissionPolicy

Pod Security Standards check security settings, but they cannot say "no `:latest` images". A `ValidatingAdmissionPolicy` can express any rule as a CEL expression. `k8s/day-4/validating-admission-policy.yaml` forbids images without an explicit tag, or tagged `:latest`, in namespaces labelled `no-latest=enforce`:

```yaml
# Optional (for fast finishers): a native guardrail, no webhook or extra tool needed.
# Rule: containers must not use the ":latest" tag (or no tag at all).
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicy
metadata:
  name: no-latest-tag
spec:
  failurePolicy: Fail
  matchConstraints:
    resourceRules:
      - apiGroups: [""]
        apiVersions: ["v1"]
        operations: ["CREATE", "UPDATE"]
        resources: ["pods"]
  validations:
    - expression: >-
        object.spec.containers.all(c,
          c.image.contains(':') && !c.image.endsWith(':latest'))
      message: "Images must use an explicit tag other than :latest"
---
# The policy only applies to namespaces labelled no-latest=enforce
apiVersion: admissionregistration.k8s.io/v1
kind: ValidatingAdmissionPolicyBinding
metadata:
  name: no-latest-tag-binding
spec:
  policyName: no-latest-tag
  validationActions: ["Deny"]
  matchResources:
    namespaceSelector:
      matchLabels:
        no-latest: enforce
```

We do not label `production`, because all our local images are tagged `:latest`. Try it in a scratch namespace instead:

```bash
kubectl apply -f k8s/day-4/validating-admission-policy.yaml
kubectl create namespace vap-demo
kubectl label namespace vap-demo no-latest=enforce

kubectl run bad --image=busybox:latest -n vap-demo --command -- sleep 60
# Result: denied: Images must use an explicit tag other than :latest

kubectl run good --image=busybox:1.37 -n vap-demo --command -- sleep 60
# Result: pod/good created

kubectl delete namespace vap-demo
```

For a real production namespace you could start with `validationActions: ["Warn"]`, which only prints a warning, before switching to `Deny`.

---

## 8. Exercise – Harden Your Own Service

**Task:** Take the `log-service` from Day 3 and apply all security hardening steps. (The manifest we deployed in Section 4.4 already contains the solution; try to write the changes yourself first, starting from `k8s/day-3/log-service-with-otel.yaml`, then compare.)

**Steps:**
1. Add security context (non-root, read-only filesystem)
2. Add necessary volume mounts (e.g., `/tmp` if needed)
3. Drop all capabilities
4. Disable service account token mounting
5. Deploy to the `production` namespace
6. Verify it still works
7. Check that the network policies of Section 5 let it work: it must be reachable through the Gateway, and it must reach `echo-service`

**Success criteria:**
* Pod runs successfully
* `kubectl exec` shows non-root user
* Service responds to requests
* Writing to `/` fails (read-only filesystem)
* `/var/run/secrets/kubernetes.io/serviceaccount/` directory does NOT exist
* From `echo-service`, a call to `log-service` is blocked

---

## Key Takeaways

* **Security is not optional** in production Kubernetes
* **Default configurations are insecure** by design (for ease of development)
* **Service account tokens are credentials** - they give API access, and most apps don't need them
* **Defense in depth:** Multiple layers (security context, PSS, network policies, admission policies, secrets)
* **Minimize blast radius:** Assume compromise, limit damage

Security is not a checkbox. It's a **continuous practice**.

---

[Next: Autoscaling & Availability](./step-02-autoscaling-availability.md)

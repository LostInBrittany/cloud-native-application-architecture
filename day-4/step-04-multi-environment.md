# Step 4 – Multi-Environment Strategy

> Background: [Kustomize](./concepts.md#kustomize-base-overlays-and-patches), [Kustomize or Helm](./concepts.md#kustomize-or-helm), [who owns the replica count](./concepts.md#who-owns-the-replica-count), [environment promotion](./concepts.md#environment-promotion).

## Overview

In production, you rarely have just one environment. You typically have:

- **Development** (dev) – Rapid iteration, frequent deployments
- **Staging** (staging) – Pre-production testing, mirrors production
- **Production** (prod) – Customer-facing, high availability

**The Problem:**
- Same application, different configurations
- Different resource limits (dev: small, prod: large)
- Different replicas (dev: 1, prod: 5)
- Different secrets, endpoints, feature flags

**The Question:** How do you manage this without copy-pasting YAML files everywhere?

---

## 1. The Anti-Pattern: Copy-Paste YAML

### 1.1 What NOT to Do

```
k8s/
├── dev/
│   ├── echo-service.yaml      # 500 lines
│   ├── log-service.yaml       # 400 lines
│   └── compute-service.yaml   # 300 lines
├── staging/
│   ├── echo-service.yaml      # 500 lines (99% identical to dev)
│   ├── log-service.yaml       # 400 lines (99% identical to dev)
│   └── compute-service.yaml   # 300 lines (99% identical to dev)
└── prod/
    ├── echo-service.yaml      # 500 lines (99% identical to dev)
    ├── log-service.yaml       # 400 lines (99% identical to dev)
    └── compute-service.yaml   # 300 lines (99% identical to dev)
```

**Problems:**
- Duplication: 1200 lines × 3 = 3600 lines
- Maintenance nightmare: a bug fix requires editing 3 files
- Drift: dev and prod diverge over time
- No single source of truth

---

## 2. The Solution: Kustomize

### 2.1 What is Kustomize?

Kustomize is a **template-free** way to customize Kubernetes manifests.

**Key Concepts:**
- **Base**: Common configuration shared across environments
- **Overlays**: Environment-specific patches (dev, staging, prod)
- **Patches**: Modifications applied on top of base

**Philosophy:** "Don't template, patch."

### 2.2 Directory Structure

```
k8s/
├── base/                      # Common configuration
│   ├── kustomization.yaml
│   ├── echo-service.yaml
│   ├── log-service.yaml
│   └── compute-service.yaml
└── overlays/
    ├── dev/                   # Dev-specific patches
    │   ├── kustomization.yaml
    │   └── patches/
    ├── staging/               # Staging-specific patches
    │   ├── kustomization.yaml
    │   └── patches/
    └── prod/                  # Prod-specific patches
        ├── kustomization.yaml
        └── patches/
```

**Result:** Base is ~1200 lines, each overlay is ~50 lines. Total: ~1350 lines (vs 3600).

---

## 3. Hands-On: Multi-Environment Setup

The repo ships the Kustomize tree for `compute-service` in `k8s/day-4/multi-env/`: one `base/` and three `overlays/` (dev, staging, prod). As in the previous steps, you **read** the files and then apply them. Notice how little each overlay contains.

```
k8s/day-4/multi-env/
├── base/
│   ├── kustomization.yaml
│   ├── compute-service.yaml
│   └── app-config.yaml
└── overlays/
    ├── dev/
    │   ├── kustomization.yaml
    │   └── config-patch.yaml
    ├── staging/
    │   └── kustomization.yaml
    └── prod/
        └── kustomization.yaml
```

### 3.1 The Base

`base/compute-service.yaml` is the common Deployment and Service. It includes all the security hardening of Step 1 (non-root user, read-only filesystem, dropped capabilities, seccomp profile). `replicas: 1` is only a default that every overlay overrides:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: compute-service
  labels:
    app: compute-service
spec:
  replicas: 1  # Will be overridden per environment
  selector:
    matchLabels:
      app: compute-service
  template:
    metadata:
      labels:
        app: compute-service
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 1000
        fsGroup: 2000
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: compute-service
          image: compute-service:latest
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_NAME
              value: "compute-service"
            - name: PORT
              value: "8080"
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop:
                - ALL
            readOnlyRootFilesystem: true
          volumeMounts:
            - name: tmp
              mountPath: /tmp
          resources:
            requests:
              memory: "128Mi"
              cpu: "100m"
            limits:
              memory: "256Mi"
              cpu: "200m"
      volumes:
        - name: tmp
          emptyDir: {}
      automountServiceAccountToken: false
---
apiVersion: v1
kind: Service
metadata:
  name: compute-service
  labels:
    app: compute-service
spec:
  type: ClusterIP
  selector:
    app: compute-service
  ports:
    - port: 8080
      targetPort: 8080
```

`base/app-config.yaml` is a ConfigMap with the default settings (the production values):

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  LOG_LEVEL: "info"
  FEATURE_FLAG_X: "off"
```

And `base/kustomization.yaml` lists what the base is made of:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

resources:
  - compute-service.yaml
  - app-config.yaml
```

### 3.2 The Dev Overlay

`overlays/dev/kustomization.yaml` puts everything in the `dev` namespace, scales down to 1 replica and lowers the resource requests (to save resources). It also applies the ConfigMap patch:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

namespace: dev

resources:
  - ../../base

# Patch: Scale down for dev (save resources)
patches:
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 1

# Patch: Lower resource requests for dev
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/memory
        value: "64Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/cpu
        value: "50m"

# Patch: ConfigMap for dev environment
  - path: config-patch.yaml
```

The patches of the first two entries are **JSON patches** (`op: replace` on an exact path). The last entry, `path: config-patch.yaml`, is a **strategic merge patch**: a partial ConfigMap, merged on top of the base one:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: app-config
data:
  LOG_LEVEL: "debug"  # More verbose in dev
  FEATURE_FLAG_X: "on"  # Test new features in dev
```

### 3.3 The Staging Overlay

Staging mirrors production but with fewer replicas:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

namespace: staging

resources:
  - ../../base

# Staging mirrors prod but with fewer replicas
patches:
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 2
```

### 3.4 The Production Overlay

Production: 5 replicas and higher resources, in the `production` namespace we created in Step 1:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

namespace: production

resources:
  - ../../base

# Production: High availability
patches:
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 5

# Production: Higher resource limits
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/memory
        value: "256Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/cpu
        value: "250m"
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/memory
        value: "512Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/cpu
        value: "500m"
```

---

## 4. Deploy to Multiple Environments

### 4.1 Preview the Generated Manifests

Before deploying, see what Kustomize will generate:

```bash
# Dev
kubectl kustomize k8s/day-4/multi-env/overlays/dev

# Staging
kubectl kustomize k8s/day-4/multi-env/overlays/staging

# Production
kubectl kustomize k8s/day-4/multi-env/overlays/prod
```

**Notice:**
- Different namespaces
- Different replica counts
- Different resource limits
- All from the same base!

### 4.2 Create Namespaces

```bash
kubectl create namespace dev
kubectl create namespace staging
# the production namespace already exists from Step 1
```

### 4.3 See What Would Change: `kubectl diff -k`

`production` already contains a `compute-service` from Step 2. Before replacing it, ask the cluster what the overlay would change, **without changing anything**:

```bash
kubectl diff -k k8s/day-4/multi-env/overlays/prod
```

(`kubectl diff` exits with status 1 when there are differences; this is not an error.) The output is a unified diff. Among other lines you will see:

```
-  replicas: 2
+  replicas: 5
...
+        - name: APP_NAME
+          value: compute-service
...
-            memory: 128Mi
+            memory: 256Mi
```

Make `kubectl diff -k` a habit before every `apply -k` in a shared environment.

### 4.4 Important: the HPA Fights the Overlay

Look at the first difference again: `replicas: 2` becomes `5`. Why is the live value 2? Because **the HPA from Step 2 owns the replica count** (2 is its minimum). If we apply the production overlay while the HPA exists, the two fight: the overlay sets `replicas: 5`, then the HPA (seeing very little CPU) scales it back down to its minimum, and every later `apply -k` sets it to 5 again. The manifest says one thing, the autoscaler another.

The rule: **when a Deployment is managed by an HPA, its manifest should not set `replicas`** (or you should not use an HPA in that environment). In this tree we want the fixed 5 replicas of the production overlay, so we delete the Step 2 HPA first:

```bash
kubectl delete hpa compute-service-hpa -n production
```

(In a real setup you would instead remove `replicas` from the base and the overlays, and ship an HPA with each overlay that needs one: see Section 7.2.)

> **Note on selector immutability.** A Deployment's `spec.selector` cannot be changed after creation. Here the overlay keeps the same labels (`app: compute-service`) as the Step 2 Deployment, so `apply` updates it in place. If you ever see `The Deployment "compute-service" is invalid: spec.selector: ... field is immutable`, delete the Deployment (`kubectl delete deployment compute-service -n <namespace>`) and apply again.

### 4.5 Deploy to Each Environment

```bash
# Deploy to dev
kubectl apply -k k8s/day-4/multi-env/overlays/dev

# Deploy to staging
kubectl apply -k k8s/day-4/multi-env/overlays/staging

# Deploy to production
kubectl apply -k k8s/day-4/multi-env/overlays/prod
```

**Note:** The `-k` flag tells kubectl to use Kustomize.

### 4.6 Verify Deployments

```bash
# Check dev (1 replica, small resources)
kubectl get deployment compute-service -n dev
kubectl get pods -n dev

# Check staging (2 replicas)
kubectl get deployment compute-service -n staging
kubectl get pods -n staging

# Check production (5 replicas, large resources)
kubectl get deployment compute-service -n production
kubectl get pods -n production -l app=compute-service
```

You should see:
- **Dev**: 1 pod
- **Staging**: 2 pods
- **Production**: 5 pods

All from the same base configuration!

---

## 5. Advanced Kustomize Patterns

### 5.1 ConfigMaps per Environment

We already met it in Section 3: the base ConfigMap holds the production values, and the dev overlay patches it with `config-patch.yaml` (debug logging, experimental feature on). Check the result in the cluster:

```bash
# Dev: patched values
kubectl get configmap app-config -n dev -o yaml

# Production: base values
kubectl get configmap app-config -n production -o yaml
```

You should see `LOG_LEVEL: debug` and `FEATURE_FLAG_X: "on"` in dev, and `LOG_LEVEL: info` and `FEATURE_FLAG_X: "off"` in production.

**Key Takeaway:** Same base, different values per environment. Dev gets debug logging and experimental features, production stays stable.

### 5.2 Image Tags per Environment

Use different image tags for each environment to control which version gets deployed. The final version of our tree, `k8s/day-4/multi-env-final/`, adds an `images:` block to each overlay (and the HTTPRoute of Section 5.3). You can see exactly what it adds:

```bash
diff -r k8s/day-4/multi-env k8s/day-4/multi-env-final
```

The three tags are the **same image** under different names. `scripts/build-all.sh` created them, and `scripts/import-day.sh 4 day4` imported them into the cluster. By hand, it would be:

```bash
docker tag compute-service:latest compute-service:dev-latest
docker tag compute-service:latest compute-service:v1.2.3-rc1   # release candidate for staging
docker tag compute-service:latest compute-service:v1.2.2       # stable version for production

k3d image import compute-service:dev-latest compute-service:v1.2.3-rc1 compute-service:v1.2.2 -c day4
```

The dev overlay of the final tree (the new part is the `images:` block, and the extra limits patch):

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

namespace: dev

resources:
  - ../../base

# Dev: Use latest image tag
images:
  - name: compute-service
    newName: compute-service
    newTag: dev-latest

# Patch: Scale down for dev (save resources)
patches:
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 1

# Patch: Lower resource requests for dev
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/memory
        value: "64Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/cpu
        value: "50m"
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/memory
        value: "128Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/cpu
        value: "100m"

# Patch: ConfigMap for dev environment (debug logging, features on)
  - path: config-patch.yaml

# Patch: HTTPRoute hostname for dev
  - target:
      kind: HTTPRoute
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/hostnames/0
        value: dev.localhost
```

The staging overlay uses `newTag: v1.2.3-rc1` and the production overlay `newTag: v1.2.2`:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

namespace: staging

resources:
  - ../../base

# Staging: Use release candidate image
images:
  - name: compute-service
    newName: compute-service
    newTag: v1.2.3-rc1

# Staging mirrors prod but with fewer replicas
patches:
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 2

# Patch: HTTPRoute hostname for staging
  - target:
      kind: HTTPRoute
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/hostnames/0
        value: staging.localhost
```

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

namespace: production

resources:
  - ../../base

# Production: Use stable pinned image version
images:
  - name: compute-service
    newName: compute-service
    newTag: v1.2.2  # Pinned stable version

# Production: High availability
patches:
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/replicas
        value: 5

# Production: Higher resource limits
  - target:
      kind: Deployment
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/memory
        value: "256Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/requests/cpu
        value: "250m"
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/memory
        value: "512Mi"
      - op: replace
        path: /spec/template/spec/containers/0/resources/limits/cpu
        value: "500m"

# Patch: HTTPRoute hostname for production
  - target:
      kind: HTTPRoute
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/hostnames/0
        value: production.localhost
```

**What this achieves:**
- **Dev**: Uses `dev-latest` (rapid iteration, always newest code)
- **Staging**: Uses `v1.2.3-rc1` (release candidate for testing)
- **Production**: Uses `v1.2.2` (stable, pinned version)

**Verify the tags:**

```bash
# Check what image each environment will use
kubectl kustomize k8s/day-4/multi-env-final/overlays/dev | grep "image:"
kubectl kustomize k8s/day-4/multi-env-final/overlays/staging | grep "image:"
kubectl kustomize k8s/day-4/multi-env-final/overlays/prod | grep "image:"
```

**Best Practice:** Never use `:latest` in production. Always pin to a specific version (e.g., `v1.2.2`).

### 5.3 HTTPRoute per Environment

To access each environment over HTTP, the final tree adds a base HTTPRoute (attached to the `web` Gateway of the `default` namespace) and each overlay patches the hostname. The route is the Gateway API equivalent of the Ingress we would have written a year ago:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: compute-service
spec:
  parentRefs:
    - name: web
      namespace: default
  hostnames:
    - localhost  # Will be patched per environment
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /compute
      backendRefs:
        - name: compute-service
          port: 8080
```

The base kustomization now lists it:

```yaml
apiVersion: kustomize.config.k8s.io/v1beta1
kind: Kustomization

resources:
  - compute-service.yaml
  - app-config.yaml
  - httproute.yaml
```

Each overlay (see the files above) patches the hostname with an inline **JSON patch**, which replaces exactly one element and leaves the rest of the route intact:

```yaml
  - target:
      kind: HTTPRoute
      name: compute-service
    patch: |-
      - op: replace
        path: /spec/hostnames/0
        value: dev.localhost
```

The Kustomize `namespace:` field puts each HTTPRoute in its own namespace, while its `parentRefs` keep pointing at the shared Gateway in `default`: this is exactly what `allowedRoutes.namespaces.from: All` made possible.

**Why JSON Patch instead of Strategic Merge?** A strategic merge patch replaces whole lists (such as `hostnames`) and is easy to get wrong; a JSON patch modifies the exact field you name.

**Before applying: one route too many.** In Step 1 we created a route in `production` (`production-routes`) that already sends `production.localhost/compute` to `compute-service`. The production overlay of the final tree adds a second one for the same host and path. Gateway API does not complain about such duplicates, and the controller silently keeps one of the two: a debugging nightmare. Delete the Step 1 route before applying the final tree (it also served `/echo` and `/log`, which we do not use for the rest of the day):

```bash
kubectl delete httproute production-routes -n production
```

**Apply the final tree** (same names as before, so the deployments are updated in place, and the routes and image tags are added):

```bash
kubectl diff -k k8s/day-4/multi-env-final/overlays/dev
kubectl apply -k k8s/day-4/multi-env-final/overlays/dev
kubectl apply -k k8s/day-4/multi-env-final/overlays/staging
kubectl apply -k k8s/day-4/multi-env-final/overlays/prod
```

**Test the routes:**

```bash
# Test dev environment
curl "http://dev.localhost:8080/compute?work=100"

# Test staging environment
curl "http://staging.localhost:8080/compute?work=100"

# Test production environment
curl "http://production.localhost:8080/compute?work=100"
```

(Without name resolution for `*.localhost`: `curl -H "Host: dev.localhost" "http://localhost:8080/compute?work=100"`.) The dev environment answers more slowly: its CPU limit is 100m, the production's is 500m.

**Why this is better:**
- DRY: the route is defined once in the base
- Only the hostname differs per environment
- JSON Patch ensures we don't lose other fields

Each environment is now accessible via its own hostname!

### 5.4 Name Prefixes/Suffixes (an alternative, not applied here)

Kustomize can also rename every resource of an overlay with a prefix:

```yaml
# In overlays/dev/kustomization.yaml
namePrefix: dev-

# Result: every resource of the overlay is renamed with the dev- prefix (the Deployment, the Service, ...)
```

We do **not** use it in this tree: the namespaces already isolate the environments, so the resources keep the same name everywhere (`compute-service` in `dev`, `staging` and `production`), which keeps the commands and the dashboards identical. A prefix is useful when several environments share **one** namespace. If you applied it here, every command of Section 8.3 would need the prefixed names.

---

## 6. ConfigMap/Secret Promotion Strategy

### 6.1 The Promotion Flow

```
Dev → Staging → Production
```

**Best Practice:**
1. **Test in dev** with debug settings
2. **Promote to staging** with production-like settings
3. **Promote to prod** only after validation

### 6.2 Example: Database Connection

**Dev:**
```yaml
DB_HOST: "dev-postgres.dev.svc.cluster.local"
DB_NAME: "app_dev"
```

**Staging:**
```yaml
DB_HOST: "staging-postgres.staging.svc.cluster.local"
DB_NAME: "app_staging"
```

**Production:**
```yaml
DB_HOST: "prod-postgres.production.svc.cluster.local"
DB_NAME: "app_prod"
```

**Secret Management:**
- Dev: Secrets in Git (acceptable for dev)
- Staging/Prod: Use **Sealed Secrets** or **External Secrets Operator**

---

## 7. Cost Optimization Considerations

### 7.1 Resource Right-Sizing per Environment

| Environment | Replicas | CPU Request | Memory Request | Cost Impact |
|-------------|----------|-------------|----------------|-------------|
| Dev         | 1        | 50m         | 64Mi           | Low         |
| Staging     | 2        | 100m        | 128Mi          | Medium      |
| Production  | 5        | 250m        | 256Mi          | High        |

**Savings:** Dev uses ~10% of production resources.

### 7.2 Autoscaling per Environment

```yaml
# Dev: No HPA (fixed 1 replica)
# Staging: HPA 2-5 replicas
# Production: HPA 5-20 replicas
# (and then no `replicas:` in the manifests of the environments that have an HPA)
```

### 7.3 Node Affinity for Cost Optimization

```yaml
# Dev: Use spot instances (cheap, can be interrupted)
nodeSelector:
  node-type: spot

# Production: Use on-demand instances (reliable)
nodeSelector:
  node-type: on-demand
```

---

## 8. Putting It All Together

### 8.1 Final Directory Structure

```
k8s/day-4/multi-env-final/
├── base/
│   ├── kustomization.yaml
│   ├── compute-service.yaml
│   ├── app-config.yaml
│   └── httproute.yaml
└── overlays/
    ├── dev/
    │   ├── kustomization.yaml (includes JSON patches for replicas, resources, image tag, ConfigMap, and HTTPRoute hostname)
    │   └── config-patch.yaml
    ├── staging/
    │   └── kustomization.yaml (includes JSON patches for replicas, image tag and HTTPRoute hostname)
    └── prod/
        └── kustomization.yaml (includes JSON patches for replicas, resources, image tag, and HTTPRoute hostname)
```

**Note:** The HTTPRoute hostname patches are inline JSON patches in each `kustomization.yaml`, not separate files.

### 8.2 Deployment Workflow

```bash
# 1. Make changes to base
vim k8s/day-4/multi-env-final/base/compute-service.yaml

# 2. See what would change in dev, then deploy it
kubectl diff -k k8s/day-4/multi-env-final/overlays/dev
kubectl apply -k k8s/day-4/multi-env-final/overlays/dev

# 3. Test in dev
curl "http://dev.localhost:8080/compute?work=100"

# 4. If good, promote to staging
kubectl diff -k k8s/day-4/multi-env-final/overlays/staging
kubectl apply -k k8s/day-4/multi-env-final/overlays/staging

# 5. Test in staging
curl "http://staging.localhost:8080/compute?work=100"

# 6. If good, promote to production
kubectl diff -k k8s/day-4/multi-env-final/overlays/prod
kubectl apply -k k8s/day-4/multi-env-final/overlays/prod

# 7. Test in production
curl "http://production.localhost:8080/compute?work=100"
```

### 8.3 Verify Everything Works

Let's verify that all the multi-environment features are working correctly. In every command, the resource is `compute-service` and the **namespace** (`dev`, `staging`, `production`) tells the environments apart.

**Step 1: Deploy all environments** (if you have not already done so in Section 5.3)

```bash
# Deploy to all three environments
kubectl apply -k k8s/day-4/multi-env-final/overlays/dev
kubectl apply -k k8s/day-4/multi-env-final/overlays/staging
kubectl apply -k k8s/day-4/multi-env-final/overlays/prod
```

**Step 2: Verify different replica counts**

```bash
# Check replicas in each environment
kubectl get deployment compute-service -n dev -o jsonpath='{.spec.replicas}' && echo " replicas in dev"
kubectl get deployment compute-service -n staging -o jsonpath='{.spec.replicas}' && echo " replicas in staging"
kubectl get deployment compute-service -n production -o jsonpath='{.spec.replicas}' && echo " replicas in production"
```

Expected output:
```
1 replicas in dev
2 replicas in staging
5 replicas in production
```

**Step 3: Verify different resource requests**

```bash
# Check CPU requests in each environment
echo "Dev CPU request:"
kubectl get deployment compute-service -n dev -o jsonpath='{.spec.template.spec.containers[0].resources.requests.cpu}'
echo ""

echo "Staging CPU request:"
kubectl get deployment compute-service -n staging -o jsonpath='{.spec.template.spec.containers[0].resources.requests.cpu}'
echo ""

echo "Production CPU request:"
kubectl get deployment compute-service -n production -o jsonpath='{.spec.template.spec.containers[0].resources.requests.cpu}'
echo ""
```

Expected output:
```
Dev CPU request:
50m
Staging CPU request:
100m
Production CPU request:
250m
```

**Step 4: Verify different ConfigMaps**

```bash
# Check LOG_LEVEL in each environment
echo "Dev LOG_LEVEL:"
kubectl get configmap app-config -n dev -o jsonpath='{.data.LOG_LEVEL}'
echo ""

echo "Production LOG_LEVEL:"
kubectl get configmap app-config -n production -o jsonpath='{.data.LOG_LEVEL}'
echo ""
```

Expected output:
```
Dev LOG_LEVEL:
debug
Production LOG_LEVEL:
info
```

**Step 5: Verify different image tags**

```bash
kubectl get deployment compute-service -n dev -o jsonpath='{.spec.template.spec.containers[0].image}' && echo
kubectl get deployment compute-service -n staging -o jsonpath='{.spec.template.spec.containers[0].image}' && echo
kubectl get deployment compute-service -n production -o jsonpath='{.spec.template.spec.containers[0].image}' && echo
```

Expected output:
```
compute-service:dev-latest
compute-service:v1.2.3-rc1
compute-service:v1.2.2
```

**Step 6: Verify different HTTPRoute hostnames**

```bash
# Check HTTPRoute hostnames
echo "Dev HTTPRoute:"
kubectl get httproute compute-service -n dev -o jsonpath='{.spec.hostnames[0]}'
echo ""

echo "Staging HTTPRoute:"
kubectl get httproute compute-service -n staging -o jsonpath='{.spec.hostnames[0]}'
echo ""

echo "Production HTTPRoute:"
kubectl get httproute compute-service -n production -o jsonpath='{.spec.hostnames[0]}'
echo ""
```

Expected output:
```
Dev HTTPRoute:
dev.localhost
Staging HTTPRoute:
staging.localhost
Production HTTPRoute:
production.localhost
```

**Step 7: Test HTTP access to all environments**

```bash
# Test dev (should respond with small work)
curl "http://dev.localhost:8080/compute?work=100"

# Test staging
curl "http://staging.localhost:8080/compute?work=100"

# Test production
curl "http://production.localhost:8080/compute?work=100"
```

All three should return JSON with a `result`, a `duration` and `workUnits: 100`.

**Step 8: Verify all pods are running**

```bash
# Check pod status across all environments
kubectl get pods -n dev -l app=compute-service
kubectl get pods -n staging -l app=compute-service
kubectl get pods -n production -l app=compute-service
```

You should see:
- **Dev**: 1 pod running
- **Staging**: 2 pods running
- **Production**: 5 pods running

**Summary of what we verified:**

| Feature | Dev | Staging | Production |
|---------|-----|---------|------------|
| Replicas | 1 | 2 | 5 |
| CPU Request | 50m | 100m | 250m |
| Memory Request | 64Mi | 128Mi | 256Mi |
| LOG_LEVEL | debug | info | info |
| FEATURE_FLAG_X | on | off | off |
| HTTPRoute Host | dev.localhost | staging.localhost | production.localhost |
| Image Tag | dev-latest | v1.2.3-rc1 | v1.2.2 |

All features working correctly: same base configuration, different values per environment.

---

## 9. Summary & Best Practices

### Key Concepts

1. **Kustomize** enables DRY (Don't Repeat Yourself) for Kubernetes manifests
2. **Base** contains common configuration
3. **Overlays** contain environment-specific patches
4. **Promotion** flows from dev → staging → prod

### Production Checklist

- [ ] Base manifests are production-ready (security, resources)
- [ ] Each environment has appropriate resource limits
- [ ] Secrets are managed securely (not in Git for prod)
- [ ] ConfigMaps are environment-specific
- [ ] Image tags are pinned in production (no `:latest`)
- [ ] Namespaces isolate environments
- [ ] Cost optimization: dev uses minimal resources

### Common Pitfalls

**Kustomize:**
- Overly complex patches → hard to understand
- Not testing generated manifests before applying
- Forgetting to update base when fixing bugs
- **Selector immutability** → if the selector changes, delete the existing Deployment before applying
- **HPA vs `replicas:`** → don't set `replicas` in a manifest that an HPA manages
- **Two routes for the same host and path** → Gateway API silently keeps one

**Multi-Environment:**
- Dev and prod drift too far apart → staging doesn't catch bugs
- Secrets in Git for production → security risk
- No promotion process → changes go straight to prod

---

## Next Steps

You've now mastered multi-environment configuration management. Next:

**Step 5: The Final Challenge** - Put all your skills to the test in a comprehensive production incident simulation.

[Continue to Step 5: The Final Challenge](./step-05-final-challenge.md)

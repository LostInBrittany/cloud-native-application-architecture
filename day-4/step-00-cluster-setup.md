# Step 0 – Day 4 Cluster Setup

> Background: [Gateway API: GatewayClass, Gateway and HTTPRoute](../day-3/concepts.md#gateway-api-gatewayclass-gateway-and-httproute) (from Day 3).

## Why a Fresh Cluster?

Day 4 focuses on **production readiness**, which means we'll be working with:
* Security policies (Pod Security Standards)
* Network policies (really enforced, as you will see)
* Multiple namespaces (default, production, dev, staging)
* Clean slate for testing hardening configurations

A fresh cluster ensures everyone starts from the same baseline.

---

## 1. Delete the Day 3 Cluster

Only one cluster can own host port `8080`, so delete the Day 3 cluster first:

```bash
k3d cluster delete day3
```

This will clean up all resources from Days 1-3.

---

## 2. Create the Day 4 Cluster

Create a new cluster with the same port mapping as Day 3:

```bash
k3d cluster create day4 --image rancher/k3s:v1.37.3-k3s1 --agents 2 -p "8080:80@loadbalancer"
```

> **If the create fails** with a port error, something else is using port 8080 (another process, or a cluster from a previous day).
> Check with `lsof -i :8080` (macOS/Linux) or `netstat -ano | findstr :8080` (Windows), stop it, and retry.

**What this does:**
* Creates a cluster named `day4`, running Kubernetes v1.37.3 (the `--image` flag pins the exact k3s version)
* Maps port `8080` on your host to port `80` of the cluster load balancer (this is where Traefik listens)
* Creates 2 agent nodes (for testing scheduling, node drains, etc.)

Wait for the cluster to be ready (~30 seconds).

---

## 3. Import the Day 4 Images

All the images of the course are built with `scripts/build-all.sh` (if you have not run it yet, run it now, it takes a few minutes). Import the Day 4 images into the cluster:

```bash
scripts/import-day.sh 4 day4
```

This imports `echo-service-hardened`, `log-service-hardened`, `echo-service-slow-start` and `compute-service` (with the extra tags used in Step 4). The images of the final challenge are imported later, into their own cluster.

> **Remember:** the manifests use `imagePullPolicy: IfNotPresent` and local tags such as `:latest`. If you rebuild an image later, import it again with `k3d image import <image> -c day4` **and** run `kubectl rollout restart deployment/<name>`, otherwise the pods keep running the old image.

---

## 4. Verify Traefik is Running

Traefik is the reverse proxy that comes pre-installed with k3s. It takes about 1 minute to fully start.

Watch all pods in the `kube-system` namespace:

```bash
kubectl get pods -n kube-system -w
```

**What you'll see (typical progression):**

**Step 1** – Helm install jobs start (first ~30 seconds):
```
NAME                                  READY   STATUS              RESTARTS   AGE
helm-install-traefik-crd-hkl4c        0/1     ContainerCreating   0          10s
helm-install-traefik-hvlnr            0/1     ContainerCreating   0          10s
coredns-xxxxxx-xxxxx                  1/1     Running             0          15s
```

**Step 2** – Helm jobs complete, Traefik pod appears (~45 seconds):
```
helm-install-traefik-crd-hkl4c        0/1     Completed           0          35s
helm-install-traefik-hvlnr            0/1     Completed           0          35s
traefik-df4ff85d6-xxxxx               0/1     ContainerCreating   0          5s
```

**Step 3** – Traefik is Running (~60 seconds):
```
traefik-df4ff85d6-xxxxx               1/1     Running             0          25s
```

**When you see Traefik with `1/1 Running`, press `Ctrl+C` to stop watching.**

> **Tip:** The `-w` flag watches for changes in real-time. This is useful when waiting for resources to be ready.

---

## 5. Enable the Gateway API in Traefik

Like on Day 3, we route traffic with the **Gateway API** (`Gateway` + `HTTPRoute`). On a fresh cluster we have to repeat the two setup steps. They use the files you already know from Day 3, so we apply them directly from `k8s/day-3/`.

**First**, turn on Traefik's Gateway provider (it is off by default). k3s lets you customize its bundled Traefik chart with a `HelmChartConfig`:

```yaml
apiVersion: helm.cattle.io/v1
kind: HelmChartConfig
metadata:
  name: traefik
  namespace: kube-system
spec:
  valuesContent: |-
    providers:
      kubernetesGateway:
        enabled: true
```

```bash
kubectl apply -f k8s/day-3/traefik-gateway-config.yaml
kubectl -n kube-system rollout status deploy/traefik
kubectl get gatewayclass
```

Traefik restarts with the new setting. When the `traefik` GatewayClass shows `ACCEPTED   True`, the controller is ready (if the list is empty, wait a few seconds and retry; the restart is triggered by a Helm job).

**Then**, create the `web` Gateway, the single entry point of the cluster:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: web
  namespace: default
spec:
  gatewayClassName: traefik
  listeners:
    - name: http
      protocol: HTTP
      port: 8000
      allowedRoutes:
        namespaces:
          from: All
```

```bash
kubectl apply -f k8s/day-3/gateway.yaml
kubectl get gateway web
```

Wait until `PROGRAMMED` is `True`. Remember: the listener `port: 8000` is the port of Traefik's `web` entrypoint **inside the Traefik pod** (the cluster load balancer's port `80` leads to it), and `allowedRoutes.namespaces.from: All` lets HTTPRoutes from **any namespace** attach to this Gateway. We need that today, because our routes will live in `default`, `production`, `dev` and `staging`.

---

## 6. Deploy the Whoami Test Service

We'll use a simple service to verify routing works before proceeding. The manifest `k8s/day-4/whoami.yaml` is already in the repo:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: whoami
  labels:
    app: whoami
spec:
  replicas: 1
  selector:
    matchLabels:
      app: whoami
  template:
    metadata:
      labels:
        app: whoami
    spec:
      containers:
        - name: whoami
          image: traefik/whoami:v1.12.0
          ports:
            - containerPort: 80
---
apiVersion: v1
kind: Service
metadata:
  name: whoami
  labels:
    app: whoami
spec:
  type: ClusterIP
  selector:
    app: whoami
  ports:
    - name: http
      port: 80
      targetPort: 80
```

Apply it:

```bash
kubectl apply -f k8s/day-4/whoami.yaml
```

Verify the pod is running:

```bash
kubectl get pods -l app=whoami
```

Expected:
```
NAME                      READY   STATUS    RESTARTS   AGE
whoami-xxxxxxxxxx-xxxxx   1/1     Running   0          10s
```

---

## 7. Create the HTTPRoute

We'll create one HTTPRoute with the routes for all the services we'll use at the beginning of Day 4.

**Why define all routes now?**
- We'll deploy `echo-service` in `default` during the security hardening exercises (`log-service` comes later, in the `production` namespace, where a second route in Step 1 exposes it at `production.localhost`)
- The `/log` rule below therefore stays a placeholder on `localhost:8080`: it keeps answering 500 for the whole day, which is expected
- Defining the routes upfront means we won't have to keep editing the route
- A route whose Service does not exist yet simply fails with an error (HTTP 500) until we deploy it

The manifest `k8s/day-4/httproute.yaml`:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: day4-routes
  namespace: default
spec:
  parentRefs:
    - name: web
      namespace: default
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /whoami
      backendRefs:
        - name: whoami
          port: 80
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
```

Notice that it is the same pattern as Day 3: it attaches to the Gateway with `parentRefs`, and the `/echo` rule strips its prefix with a `URLRewrite` filter (so `/echo/info` reaches echo-service as `/info`).

> **Note:** There is no catch-all `/` route. With a `PathPrefix` of `/` it would match every path and hide the routing errors we want to see. Access whoami explicitly via `/whoami`.

Apply it:

```bash
kubectl apply -f k8s/day-4/httproute.yaml
```

---

## 8. Test the Route

Wait a few seconds for Traefik to pick up the route, then test the whoami service:

```bash
curl localhost:8080/whoami
```

Expected output (something like):

```
Hostname: whoami-6b8...
IP: 10.42.0.5
IP: ::1
RemoteAddr: 10.42.0.4:52134
GET /whoami HTTP/1.1
Host: localhost:8080
User-Agent: curl/7.x.x
Accept: */*
...
```

**If you see this output, your cluster and Gateway are working correctly!**

**Optional:** Verify that routes for not-yet-deployed services return an error:

```bash
curl -i localhost:8080/echo
# Expected: 500 Internal Server Error (the Service echo-service does not exist yet)

curl -i localhost:8080/log
# Expected: 500 Internal Server Error (there is no log-service in `default`; it is deployed later in `production`, so this stays a 500)
```

This is normal! We'll deploy `echo-service` during the security hardening exercises in Step 1 (the `/echo` route then starts answering; `/log` stays a 500 on `localhost:8080`, see above). You can see the reason in the route status:

```bash
kubectl describe httproute day4-routes | grep -B4 ResolvedRefs
# Reason: BackendNotFound ... service "echo-service" not found
```

**Also verify that undefined paths return 404:**

```bash
curl -i localhost:8080/
# Expected: 404 page not found (no default route defined)

curl -i localhost:8080/nonexistent
# Expected: 404 page not found
```

---

## 9. Troubleshooting

### Issue: `curl: (52) Empty reply from server`

**Cause:** Traefik is not ready yet.

**Solution:**
```bash
# Check Traefik status
kubectl get pods -n kube-system -l app.kubernetes.io/name=traefik

# Wait for it to be Running, then retry curl
```

### Issue: `curl: (7) Failed to connect`

**Cause:** Port mapping may not be working.

**Solution:**
```bash
# Check k3d cluster exists and has port mapping
k3d cluster list

# Recreate if needed
k3d cluster delete day4
k3d cluster create day4 --image rancher/k3s:v1.37.3-k3s1 --agents 2 -p "8080:80@loadbalancer"
```

If the create fails with a port error, see the `lsof -i :8080` check in section 2.

### Issue: `404 page not found` on `/whoami`

**Cause:** The Gateway provider is not enabled, the HTTPRoute is not attached, or the Service selector does not match.

**Solution:**
```bash
# Is the Gateway programmed?
kubectl get gateway web

# Is the route accepted by the Gateway?
kubectl describe httproute day4-routes

# Does the Service have endpoints?
kubectl get endpointslices -l kubernetes.io/service-name=whoami

# If there are no endpoints, check that the pod labels match the Service selector
kubectl get pods --show-labels
```

### Issue: `no available server` or `Bad Gateway`

**Cause:** The route exists but its pods are not ready yet. Wait a few seconds and retry.

---

## 10. You're Ready for Day 4!

Once you can successfully `curl localhost:8080/whoami` and get a response, you're ready to proceed.

Throughout Day 4, we'll add more routes as we deploy hardened workloads.

---

**Summary of what you have:**
* Fresh `day4` k3d cluster (Kubernetes v1.37.3) with 2 agent nodes
* The Day 4 images imported
* Traefik running, with its Gateway API provider enabled
* A `web` Gateway and an HTTPRoute (`day4-routes`)
* Whoami test service deployed and accessible at `localhost:8080`

---

[Next: Security Hardening](./step-01-security-hardening.md)

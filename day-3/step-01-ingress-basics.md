# Step 1 – Ingress and Gateway API

> Background: [Ingress and Ingress controllers](./concepts.md#ingress-and-ingress-controllers), [Gateway API](./concepts.md#gateway-api-gatewayclass-gateway-and-httproute), [path rewriting with URLRewrite](./concepts.md#path-rewriting-with-urlrewrite), [ingress-nginx retirement and Traefik on k3s](./concepts.md#ingress-nginx-retirement-and-traefik-on-k3s).

Before diving into complex resilience patterns, we need a reliable way to expose our services.
Up to now, we've experimented with `kubectl port-forward` or simple LoadBalancers. In a real platform, we put a **reverse proxy** at the edge of the cluster.

This step has two parts. First (about 15 minutes) we use the classic **Ingress**. Then we rebuild the same routing with its successor, the **Gateway API**, which is what we will use for the rest of Day 3 and Day 4.

## 1. Ingress

### 1.1 What is an Ingress?

At its most basic level, an **Ingress** is a smart router (reverse proxy) that sits at the edge of your cluster. It allows all your Kubernetes services to be accessible behind a **single external IP address** (or entrypoint).

Instead of creating a separate LoadBalancer for every service (which is expensive and difficult to manage), you create one Ingress. It accepts incoming traffic and routes it to the correct internal Service based on rules you define.

Technically speaking:
*   **Service (L4)**: Routes raw TCP/UDP traffic to Pods. Main usage: internal communications.
*   **Ingress (L7)**: Routes HTTP/HTTPS traffic from the outside world to Services.

It handles:
*   **Single Entry Point**: One IP for the whole cluster.
*   **Path Routing**: e.g., `/api` -> `backend-service`, `/` -> `frontend-service`.
*   **Host Routing**: e.g., `api.example.com`, `app.example.com`.
*   **TLS Termination**: Handles SSL/HTTPS so your services don't have to.

An Ingress is only a set of rules. Something has to read them and do the routing: the **Ingress Controller**. In our local `k3d` cluster, k3s ships **Traefik** as the controller. It listens on port `80` of the cluster load balancer, which `k3d` maps to port `8080` on your host.

### 1.2 Cluster setup

Let's start fresh with a cluster tailored for Day 3.

```bash
# Delete previous cluster
k3d cluster delete day2

# Create the Day 3 cluster, mapping port 8080 (host) to 80 (cluster load balancer)
k3d cluster create day3 --image rancher/k3s:v1.37.3-k3s1 --agents 2 -p "8080:80@loadbalancer"
```

> **If the create fails** with a port error, something else is using port 8080 (another process, or a cluster from a previous day).
> Check with `lsof -i :8080` (macOS/Linux) or `netstat -ano | findstr :8080` (Windows), stop it, and retry.

All the images of the course are built with `scripts/build-all.sh` (if you have not run it yet, run it now, it takes a few minutes). Import the Day 3 images into the cluster:

```bash
scripts/import-day.sh 3 day3
```

Wait until Traefik is running (k3d takes a minute to start it):

```bash
kubectl get pods -n kube-system -l app.kubernetes.io/name=traefik
```

> **Troubleshooting:**
> If you get `curl: (52) Empty reply from server` later on, **Traefik is not ready yet**.
> Wait for its pod to be `Running` and `1/1`.

### 1.3 Deploy the services

We need something to route to. The manifest `k8s/day-3/whoami.yaml` deploys `whoami`, a tiny service that echoes back the request it receives:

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
          image: traefik/whoami:v1.11.0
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

We also need the two services we have been building, `echo-service` and `log-service`. They are in `k8s/day-3/backends.yaml` (images `echo-service-with-delay:latest` and `log-service-with-service-dependencies:latest`, both already imported). Apply both files:

```bash
kubectl apply -f k8s/day-3/whoami.yaml -f k8s/day-3/backends.yaml
kubectl get pods
```

### 1.4 Create an Ingress

The manifest `k8s/day-3/ingress.yaml` maps URL paths to Services:

```yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: day3-ingress
spec:
  ingressClassName: traefik
  rules:
    - http:
        paths:
          - path: /whoami
            pathType: Prefix
            backend:
              service:
                name: whoami
                port:
                  number: 80
          - path: /echo
            pathType: Prefix
            backend:
              service:
                name: echo-service
                port:
                  number: 8080
          - path: /log
            pathType: Prefix
            backend:
              service:
                name: log-service
                port:
                  number: 8080
          - path: /
            pathType: Prefix
            backend:
              service:
                name: whoami
                port:
                  number: 80
```

Things to notice:
*   `ingressClassName: traefik` says which controller must handle this Ingress. A cluster can run several.
*   Each rule matches a path **prefix** and names a Service and port.
*   `/` is the catch-all: anything that matches no other prefix goes to `whoami`.

Apply it:

```bash
kubectl apply -f k8s/day-3/ingress.yaml
```

### 1.5 Test it

```bash
curl localhost:8080/whoami
curl localhost:8080/log
curl -i localhost:8080/echo/info
```

`/whoami` answers with something like:

```text
Hostname: whoami-6b8...
IP: 10.42.0.5...
GET /whoami HTTP/1.1
Host: localhost:8080
...
```

`/log` is answered by `log-service`. But `/echo/info` returns a **404 from echo-service**. Why? Traefik forwards the path unchanged, so `echo-service` receives `GET /echo/info`, and it only knows `/info`. The Ingress we wrote has no way to say "strip the `/echo` prefix". Standard Ingress cannot express this: controllers add proprietary annotations or custom resources for it. Keep this in mind for the second part.

## 2. Why Gateway API?

Ingress is simple, but that simplicity is its limit. It has one object that mixes everything, and anything beyond host and path (rewrites, header matching, traffic splitting, timeouts) lives in controller-specific **annotations** that do not port from one controller to another. In March 2026 the Kubernetes project retired `ingress-nginx`, the most widely used Ingress controller, which pushed many teams to migrate. The **Gateway API** is the official successor, and it splits the job between three roles:

*   **GatewayClass**: which controller implementation is available (provided by the platform vendor; here, Traefik).
*   **Gateway**: the entry point itself: listeners, ports, protocols (owned by the cluster operator).
*   **HTTPRoute**: the routing rules, which attach to a Gateway (owned by the application team, in their own namespace).

Rewrites, header matches and weighted backends are part of the standard `HTTPRoute`, not annotations. The old Ingress API still works, but it is frozen.

## 3. The same routing with Gateway API

### 3.1 Enable the Gateway provider in Traefik

k3s already installs the Gateway API CRDs (`kubectl get crd | grep gateway.networking.k8s.io` shows `gateways`, `httproutes`, ...), and Traefik v3 supports Gateway API, but its Gateway provider is **off by default**. k3s lets you customize its bundled Traefik chart with a `HelmChartConfig`. The manifest `k8s/day-3/traefik-gateway-config.yaml` turns the provider on:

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

### 3.2 Delete the Ingress

Both APIs can coexist, but we want to prove the HTTPRoutes do the work, so remove the Ingress first:

```bash
kubectl delete -f k8s/day-3/ingress.yaml
curl -i localhost:8080/log      # now a 404 from Traefik
```

Traefik needs a second or two to drop the route: if you still get `200`, wait a moment and repeat the `curl`.

### 3.3 Create the Gateway

The manifest `k8s/day-3/gateway.yaml` declares the entry point:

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

*   `gatewayClassName: traefik` selects Traefik as the implementation.
*   The listener `port: 8000` is the port of Traefik's `web` **entrypoint inside the Traefik pod**. That is the port the cluster load balancer's port `80` leads to. It must match the entrypoint, not the host port `8080`.
*   `allowedRoutes.namespaces.from: All` lets HTTPRoutes from **any namespace** attach to this Gateway (we will need this on Day 4).

This `web` Gateway in the `default` namespace is the single entry point for the rest of the course.

### 3.4 Create the HTTPRoute

The manifest `k8s/day-3/httproutes.yaml` has the same rules as the Ingress:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: day3-routes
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
    - matches:
        - path:
            type: PathPrefix
            value: /
      backendRefs:
        - name: whoami
          port: 80
```

*   `parentRefs` attaches the route to the `web` Gateway.
*   Each rule has `matches` (what to select) and `backendRefs` (where to send it).
*   The `/echo` rule uses a `URLRewrite` filter with `ReplacePrefixMatch`: `/echo/info` is rewritten to `/info` before reaching the service. This is what the Ingress could not do.

```bash
kubectl apply -f k8s/day-3/gateway.yaml -f k8s/day-3/httproutes.yaml
kubectl get gateway web
kubectl describe httproute day3-routes
```

The Gateway should show `PROGRAMMED   True`, and the route conditions `Accepted` and `ResolvedRefs` should be `True`.

### 3.5 Test it

```bash
curl localhost:8080/echo/info     # echo-service JSON: the prefix is rewritten
curl localhost:8080/log           # log-service
curl localhost:8080/              # whoami
```

> **Note:** Traefik does not add an `X-Request-ID` header to requests. If you look at the headers received by the services, you will see `X-Forwarded-*` but no request id. This matters in Step 3 (distributed tracing), where our services generate their own correlation id.

## 4. Checkpoint

You should be able to answer:
*   What is the difference between an Ingress and an Ingress Controller?
*   Which three Gateway API resources split the responsibilities, and who owns each?
*   Why did `/echo/info` fail with the Ingress and work with the HTTPRoute?
*   Why is the Gateway listener port `8000` while we `curl` port `8080`?

**Why this matters**:
For the rest of Day 3 and Day 4, we assume all services are accessible via `localhost:8080/service-name`, through HTTPRoutes attached to the `web` Gateway. We stop fighting with `port-forward` commands in separate terminal tabs.

---

[Next: Graceful Degradation](./step-02-graceful-degradation.md)

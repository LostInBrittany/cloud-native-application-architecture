# Step 1 – Build and Deploy the Log Service

> Background: [configuration outside the image](../day-1/concepts.md#configuration-outside-the-image) and [getting local images into the cluster](../day-1/concepts.md#getting-local-images-into-the-cluster) (Day 1).

## Objectives

In Day 1, you used a pre-built `echo-service`.
In Day 2, we need a service that we can **inspect and modify** to understand:

* Health probes (Liveness/Readiness)
* Configuration loading (ConfigMaps/Secrets)
* Rolling updates and rollbacks

Therefore, you will build and deploy the **`log-service`** from source.

---

## 1. The Specification

The `log-service` is a simple HTTP service that:

1. Listens on port **8080**.
2. Logs every request to **stdout** (JSON format preferred).
3. Returns a JSON response containing:
    * The request details (method, path, headers).
    * System information (hostname, version, log level).

> **Security note**: a service that echoes its whole environment back to any caller leaks secrets (database passwords, API keys) to anyone who can reach it. That is why the spec returns only a few harmless settings, and why we will inject a real secret in Step 6 and never print it.

### Why a Service We Can Read and Change?

Later today, we will *break* this service (e.g., make it unhealthy) to see how Kubernetes reacts. That "white-box" testing needs a service whose code you can read and modify, which is why we do not use a pre-built image. The reference implementation below is enough for that.

---

## 2. Implementation

### Option A: Use the Reference Implementation (Default Path)

We provide a reference implementation in `services/day-2/log-service-step-01`.
It uses Node.js and Express. **Everyone follows this path**, so that the next steps work identically on every laptop.

Review the code:

* **[server.js](../services/day-2/log-service-step-01/server.js)**: Note the request logging middleware.
* **[Dockerfile](../services/day-2/log-service-step-01/Dockerfile)**: Standard Node.js Alpine build.

You will build the image as `log-service:v1` and deploy it with the provided manifest:

* **[log-service.yaml](../k8s/day-2/log-service.yaml)**: Ready-to-use Kubernetes manifest.

### Option B: Use the PHP Implementation (Alternative)

If you prefer PHP, we also provide a simplified PHP version in `services/day-2/log-service-php`.

* **[index.php](../services/day-2/log-service-php/index.php)**: A simple script using PHP's built-in server.
* **[Dockerfile](../services/day-2/log-service-php/Dockerfile)**: Based on `php:8.5-cli-alpine`.

Build the image as `log-service:v1-php` and use this manifest instead of `log-service.yaml`:

* **[log-service-php.yaml](../k8s/day-2/log-service-php.yaml)**: same Deployment name, Service name and label (`log-service`) as the Node version, so every later command works unchanged.

> **The PHP version covers steps 1–5.** The ConfigMap, probe and rollout steps need the extra endpoints (`/admin`, `/healthz`, `/readyz`) that only the Node reference implements. From Step 6, switch to the Node reference.

### Option C: Bring Your Own Code (Optional, for fast finishers)

Fast finishers can write their own version in Python (Flask/FastAPI), Go, or Java, as long as it meets the **specification** above. You would need to add the same endpoints as the Node reference in steps 6 and 7 yourself, so only try this if you have time to spare.

---

## 3. Build and Load the Image

Build the Docker image (from the repository root):

```bash
docker build -t log-service:v1 services/day-2/log-service-step-01
```

*(PHP: `docker build -t log-service:v1-php services/day-2/log-service-php`)*

**Crucial Step**: Load the image into the `k3d` cluster.

Since `k3d` runs in Docker, the cluster nodes cannot see your local Docker daemon's images unless you import them.

```bash
k3d image import log-service:v1 -c day2
```

*(PHP: `k3d image import log-service:v1-php -c day2`)*

---

## 4. Inspect the Kubernetes Manifest

Read `k8s/day-2/log-service.yaml` before applying it. It contains two objects:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: log-service
  labels:
    app: log-service
spec:
  replicas: 1
  selector:
    matchLabels:
      app: log-service
  template:
    metadata:
      labels:
        app: log-service
    spec:
      containers:
        - name: log-service
          image: log-service:v1
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_VERSION
              value: "v1"
            - name: LOG_LEVEL
              value: "info"
---
apiVersion: v1
kind: Service
metadata:
  name: log-service
  labels:
    app: log-service
spec:
  type: LoadBalancer
  selector:
    app: log-service
  ports:
    - name: http
      port: 8080
      targetPort: 8080
```

Things to notice:

* `image: log-service:v1` with `imagePullPolicy: IfNotPresent`: Kubernetes uses the image we imported instead of trying to download it (important for local images!).
* The Service selects Pods by the label `app: log-service`.
* `type: LoadBalancer` on port 8080: with the port mapping from Step 0, this is reachable at `http://localhost:8080`.

---

## 5. Deploy and Verify

Apply the manifest:

```bash
kubectl apply -f k8s/day-2/log-service.yaml
```

*(PHP: `kubectl apply -f k8s/day-2/log-service-php.yaml`)*

Verify it is running:

```bash
kubectl get pods
```

Check the logs (this is why we built it!):

```bash
# Generate some traffic (using the integrated k3d load balancer)
curl localhost:8080

# Check logs
kubectl logs -l app=log-service
```

✅ **Checkpoint**: You have a running service that you built, loaded, and deployed.

# Step 3 – Service-to-Service Communication

## Objectives

In this step, you will:

* Deploy two cooperating services: `service-a` and `service-b`
* Understand how **Service Discovery** works in Kubernetes (DNS)
* Observe how **Environment Variables** are used to configure services
* Verify that `service-a` can talk to `service-b` using its stable Service name

---

## Context: The Application Architecture

> Background: [Cluster DNS and service discovery](./concepts.md#cluster-dns-and-service-discovery)

We are building a tiny distributed system:

```mermaid
graph LR
    User((User)) -->|HTTP GET /info| ServiceA[Service A]
    ServiceA -->|HTTP GET /info| ServiceB[Service B]
```

* **Service A**: The "frontend" service (API gateway style). It calls Service B to enrich its response.
* **Service B**: A backend service.

Review the code in `services/day-1/service-a/server.js`:

```javascript
const SERVICE_B_URL = process.env.SERVICE_B_URL ?? "http://service-b:8080";
// ...
const response = await fetch(`${SERVICE_B_URL}/info`);
```

The address of Service B is **configuration**, not code: it comes from the environment variable `SERVICE_B_URL`, with a default of `http://service-b:8080`.
That default works because Kubernetes provides **Cluster DNS** that resolves Service names to IP addresses.

---

## Step 3.1 – Build and Import Images

We need to build both images and import them into `k3d`.

### Service A

```bash
cd services/day-1/service-a
docker build -t service-a:dev .
k3d image import service-a:dev -c day1
```

### Service B

```bash
cd ../service-b
docker build -t service-b:dev .
k3d image import service-b:dev -c day1
```

⚠️ **Don’t forget the `k3d image import` step.** If you forget it, Kubernetes will try to pull the image from Docker Hub and fail (ImagePullBackOff).

---

## Step 3.2 – Inspect the Manifests and Deploy

Go back to the root of the repository.

```bash
cd ../../..
```

Open `k8s/day-1/service-a.yaml`. Look at the environment of the container: this is where `SERVICE_B_URL` is set.

```yaml
          env:
            - name: APP_NAME
              value: "service-a"
            - name: APP_VERSION
              value: "dev"
            - name: FEATURE_FLAG_X
              value: "off"
            - name: SERVICE_B_URL
              value: "http://service-b:8080"
```

The Service of `service-a` is of type `LoadBalancer`; `service-b` stays `ClusterIP`, since only `service-a` needs to be called from your laptop:

```yaml
spec:
  type: LoadBalancer
  selector:
    app: service-a
```

### Port 8080 can only be used once

> Background: [ClusterIP, NodePort and LoadBalancer, and host ports](./concepts.md#clusterip-nodeport-and-loadbalancer-and-host-ports)

Remember that in Step 2 `echo-service` is a `LoadBalancer` on port 8080, and that your cluster publishes **one** host port 8080. In k3s, each `LoadBalancer` Service claims its port on the node, so a second `LoadBalancer` on port 8080 would stay stuck in `<pending>`.

This is a lesson about **host ports**: they are a scarce, shared resource. (On a real cloud, every LoadBalancer gets its own IP address and the problem does not exist. It is also why, later in the course, we will route many services through a single entry point.)

So, before deploying `service-a`, switch `echo-service` back to a cluster-internal Service:

```bash
kubectl patch service echo-service -p '{"spec":{"type":"ClusterIP"}}'
kubectl get service echo-service
```

`TYPE` is now `ClusterIP`.

Apply the manifests:

```bash
kubectl apply -f k8s/day-1/service-a.yaml
kubectl apply -f k8s/day-1/service-b.yaml
```

Verify that both are running:

```bash
kubectl get pods
kubectl get services
```

You should see:

* Pods for A and B (and still `echo-service`)
* Services `service-a` (`LoadBalancer`, with an `EXTERNAL-IP`) and `service-b` (`ClusterIP`)

---

## Step 3.3 – Test the Communication

We access `service-a` from our laptop, through the load balancer:

```bash
curl http://localhost:8080/info
```

### What to Observe

The response should look like this:

```json
{
  "app": {
    "name": "service-a",
    "version": "dev"
  },
  "runtime": { ... },
  "serviceB": {
    "app": {
      "name": "service-b",
      "version": "dev"
    },
    ...
  }
}
```

If you see the `serviceB` section populated, it means:

1. Request went from **Your Laptop** → **Service A** (via the LoadBalancer on port 8080)
2. **Service A** resolved `service-b` via Kubernetes DNS
3. Request went from **Service A** → **Service B**
4. Response travelled all the way back

This confirms that **Service Discovery** is working!

---

## Optional: Observe Load Balancing in Action

> Background: [Connection-level load balancing](./concepts.md#connection-level-load-balancing)

If we scale **Service B**, the Service in front of it spreads traffic between the instances.

1. **Scale Service B**:

   ```bash
   kubectl scale deployment service-b --replicas=3
   ```

2. **Wait for Pods to be ready**:

   ```bash
   kubectl get pods -w
   ```

3. **Generate Traffic** from inside the cluster:

   A temporary Pod calls `service-b` by its Service name. Each `curl` opens a new connection, so the Service can pick a different Pod each time (the `sleep` gives `kubectl` time to attach before the output starts):

   ```bash
   kubectl run curl --rm -it --image=curlimages/curl:8.24.0 --restart=Never -- \
     sh -c 'sleep 3; for i in $(seq 10); do curl -s service-b:8080/info; echo; done'
   ```

   Look at the `runtime.hostname` field: you should see the 3 different Pod names of Service B.

   Now call it through Service A, from your laptop:

   ```bash
   for i in $(seq 10); do curl -s localhost:8080/info | grep -o '"serviceB":.*' | grep -o '"hostname":"[^"]*"'; done
   ```

   Surprise: you will probably see **the same** Service B Pod every time. Kubernetes balances **connections**, not requests. The `fetch` in Service A keeps its connection to Service B open (HTTP keep-alive) and reuses it, so all requests ride the same connection, and therefore the same Pod. Each `curl` in the Pod above opened a new connection each time. Load balancing at the request level is a job for a smarter layer (a proxy, a service mesh, a gateway), which we will meet later in the course.

4. **Change the configuration without changing the code** (optional):

   ```bash
   kubectl set env deployment/service-a SERVICE_B_URL=http://service-b:9999
   curl http://localhost:8080/info
   ```

   Wait for the new Pod to be ready (the command may take a few seconds). The `curl` then also takes about 7 seconds to answer, because nothing listens on port 9999 and the connection attempt has to time out. `serviceB` now reports an error: Service A is looking at a wrong address. Put the correct value back:

   ```bash
   kubectl set env deployment/service-a SERVICE_B_URL=http://service-b:8080
   ```

   Same image, different behaviour: that is configuration outside the image.

---

## Key Takeaways

* **Service Discovery**: In Kubernetes, you don't need to know IP addresses. You use the **Service Name** as the hostname.
* **Separation of Concerns**: Service A doesn't know how many instances of Service B exist. It just calls the URL.
* **Configuration in the environment**: the address of Service B is an environment variable set in the manifest, not a value baked into the image.
* **Host ports are shared**: only one `LoadBalancer` can own port 8080 on your laptop, so we moved the entry point from `echo-service` to `service-a`.
* **Stable endpoints**: Even if Service B pods die and are replaced, the DNS name `service-b` remains stable.

# Step 6 – ConfigMaps & Secrets: Decoupling Config from Code

> Background: [ConfigMaps and Secrets](./concepts.md#configmaps-and-secrets), [Secrets are not encrypted](./concepts.md#secrets-are-not-encrypted), [env vars vs mounted files](./concepts.md#env-vars-vs-mounted-files), [rollouts and revisions](./concepts.md#rollouts-and-revisions).

![ConfigMaps & Secrets](/img/day-2/06-configmaps-and-secrets-01.jpg)
---
![Config files are a bad practice](/img/day-2/06-configmaps-and-secrets-02.jpg)
---
![Config maps](/img/day-2/06-configmaps-and-secrets-03.jpg)
---
![Creating a Config Map](/img/day-2/06-configmaps-and-secrets-04.jpg)
---
![Describing a Config Map](/img/day-2/06-configmaps-and-secrets-05.jpg)
---
![Using a Config Map in a Pod](/img/day-2/06-configmaps-and-secrets-06.jpg)
---
![Using a Config Map in a Pod](/img/day-2/06-configmaps-and-secrets-07.jpg)
---
![Using a Config Map in a Pod](/img/day-2/06-configmaps-and-secrets-08.jpg)
---
![Kubernetes secrets](/img/day-2/06-configmaps-and-secrets-09.jpg)
---
![A warning on Kubernetes Secrets](/img/day-2/06-configmaps-and-secrets-10.jpg)
---
![Creating a Secret](/img/day-2/06-configmaps-and-secrets-11.jpg)
---
![Verifying a Secret](/img/day-2/06-configmaps-and-secrets-12.jpg)
---
![Decoding a Secret](/img/day-2/06-configmaps-and-secrets-13.jpg)
---
![Using a Secret in a Pod](/img/day-2/06-configmaps-and-secrets-14.jpg)
---
![Using a Secret in a Pod](/img/day-2/06-configmaps-and-secrets-15.jpg)
---
![Using a Secret in a Pod](/img/day-2/06-configmaps-and-secrets-16.jpg)
---

## Concept

Cloud native applications should **not** have configuration baked into the container image.
If you need to change a database URL or an API key, you shouldn't have to rebuild the Docker image.

Kubernetes solves this with:

1.  **ConfigMaps**: For non-sensitive data (feature flags, UI colors, hostnames).
2.  **Secrets**: For sensitive data (passwords, API keys, tokens).

Both can be injected into Pods as **Environment Variables** or **Files**.

---

## 1. The Service Code (v2)

We want the `log-service` to be configurable without touching the code.
The reference implementation in `services/day-2/log-service-step-06` already supports two new features driven by environment variables:

1.  **`PROCESS_NAME`**: if set, it is included in the JSON of every log line (e.g., `"process": "SuperLogger"`).
2.  **`API_KEY`**: a new route `/admin` checks the request header `X-API-KEY`. If `API_KEY` is set and the header does not match, it returns `401 Unauthorized`; otherwise `200 OK`.

Read the code, and look for the lines marked `[NEW]`:

* **[server.js](../services/day-2/log-service-step-06/server.js)**

*(Fast finishers who wrote their own service in Step 1: add these two features to yours instead.)*

### Build and Load the Image

```bash
docker build -t log-service:v2 services/day-2/log-service-step-06
k3d image import log-service:v2 -c day2
```

This is a **new tag** (`v2`), so the nodes will not confuse it with `v1`.

---

## 2. Create ConfigMap and Secret

We have prepared a manifest `k8s/day-2/log-config-secret.yaml`:

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: log-config
data:
  PROCESS_NAME: "SuperLogger"
---
apiVersion: v1
kind: Secret
metadata:
  name: log-secret
type: Opaque
stringData:
  API_KEY: "secret123"
```

Apply it:

```bash
kubectl apply -f k8s/day-2/log-config-secret.yaml
```

---

## 3. Deploy v2

The Deployment that injects these values is a new file, `k8s/day-2/log-service-v2.yaml`, so that we never edit the file of the previous step. It is the same Deployment and Service as `log-service.yaml`, with three differences in the container. Read them:

```yaml
      containers:
        - name: log-service
          image: log-service:v2
          imagePullPolicy: IfNotPresent
          ports:
            - containerPort: 8080
          env:
            - name: APP_VERSION
              value: "v2"
            - name: LOG_LEVEL
              value: "info"
            # Injected from the ConfigMap log-config
            - name: PROCESS_NAME
              valueFrom:
                configMapKeyRef:
                  name: log-config
                  key: PROCESS_NAME
            # Injected from the Secret log-secret
            - name: API_KEY
              valueFrom:
                secretKeyRef:
                  name: log-secret
                  key: API_KEY
```

* `image: log-service:v2` (a new image tag)
* `PROCESS_NAME` comes from the ConfigMap `log-config` (`configMapKeyRef`)
* `API_KEY` comes from the Secret `log-secret` (`secretKeyRef`)

Apply it (it updates the existing `log-service` Deployment) and wait for the rollout to complete:

```bash
kubectl apply -f k8s/day-2/log-service-v2.yaml
kubectl rollout status deployment/log-service
```

---

## 4. Verification

### Check ConfigMap Injection

Tail the logs:

```bash
kubectl logs -l app=log-service -f
```

Generate a request (in another terminal):

```bash
curl localhost:8080
```

You should see `"process": "SuperLogger"` in the logs. The app read the config!

### Check Secret Protection

Try to access the admin endpoint without a key:

```bash
curl -v localhost:8080/admin
```

Response: `401 Unauthorized`. The Secret is working.

Now provide the key:

```bash
curl -v -H "X-API-KEY: secret123" localhost:8080/admin
```

Response: `200 OK`. Access granted.

---

## 5. Wait... Are Secrets Safe?

You might think that because it's called a "Secret", it is encrypted and safe.
**Think again.**

Try this command to view the secret you just created:

```bash
kubectl get secret log-secret -o yaml
```

You will see something like:

```yaml
data:
  API_KEY: c2VjcmV0MTIz
```

That strange string `c2VjcmV0MTIz` is **not encryption**. It is just **Base64 encoding**.
Anyone with `kubectl` access can decode it instantly:

```bash
echo "c2VjcmV0MTIz" | base64 -d
# Output: secret123
```

> [!WARNING]
> Kubernetes Secrets are stored as **Base64 encoded strings**.
> They are **NOT** encrypted by default (unless your administrator has configured Encryption at Rest for etcd).
> Do not commit raw Secrets to Git! Use tools like Sealed Secrets, SOPS, or Vault for real production secrets. The **External Secrets Operator** is the other common answer: it syncs Secrets from an external store (AWS Secrets Manager, Vault, ...) so that no secret value lives in Git at all.

---

## 6. Rollouts: Updating, Failing and Rolling Back (about 20 min)

You have just done a rolling update (`v1` to `v2`) without noticing. Kubernetes creates a new ReplicaSet, starts the new Pod, and only then removes the old one. Let's look at how to observe, break and undo that process.

### 6.1 Observe a rollout

```bash
kubectl rollout status deployment/log-service
kubectl rollout history deployment/log-service
```

```text
REVISION  CHANGE-CAUSE
1         <none>
2         <none>
```

Each revision is a ReplicaSet kept by the Deployment. (`CHANGE-CAUSE` is empty because we did not annotate the changes.)

### 6.2 Deploy a broken version, on purpose

Point the Deployment at an image tag that does not exist:

```bash
kubectl set image deployment/log-service log-service=log-service:v99
kubectl get pods
```

```text
NAME                           READY   STATUS             RESTARTS   AGE
log-service-5b9cb54769-rq4tx   0/1     ImagePullBackOff   0          20s
log-service-847f78f7b9-czgb6   1/1     Running            0          34s
```

The new Pod can never start (`ImagePullBackOff`), but the **old Pod keeps running** and the Service keeps answering:

```bash
curl localhost:8080
kubectl rollout status deployment/log-service --timeout=15s
```

`curl` still works, and `rollout status` gives up with `error: timed out waiting for the condition`. This is the safety net of rolling updates: a bad version never replaces the last good one.

### 6.3 Roll back

```bash
kubectl rollout undo deployment/log-service
kubectl rollout status deployment/log-service
kubectl rollout history deployment/log-service
```

The broken Pod is removed and the Deployment is back on `v2`. (The history shows a new revision number: an undo is a new rollout that reuses an old ReplicaSet.)

> `kubectl set image` changed the live object but not your YAML file. In real life you would fix the file in Git and `kubectl apply` it.

### 6.4 A ConfigMap change does not restart anything

Change the ConfigMap:

```bash
kubectl patch configmap log-config --type merge -p '{"data":{"PROCESS_NAME":"MegaLogger"}}'
```

Now look at the environment of the running Pod:

```bash
kubectl exec deployment/log-service -- env | grep PROCESS_NAME
```

```text
PROCESS_NAME=SuperLogger
```

Still the old value! Environment variables are read **once**, when the container starts. Kubernetes does not restart Pods when a ConfigMap changes. Force it:

```bash
kubectl rollout restart deployment/log-service
kubectl rollout status deployment/log-service
kubectl exec deployment/log-service -- env | grep PROCESS_NAME
```

```text
PROCESS_NAME=MegaLogger
```

Restore the original ConfigMap value for the next steps:

```bash
kubectl apply -f k8s/day-2/log-config-secret.yaml
```

(Pods only pick it up the next time they restart. Step 7 deploys a new version, which does exactly that.)

✅ **Checkpoint**: after all these experiments, the Deployment runs `log-service:v2` again:

```bash
kubectl get deployment log-service -o jsonpath='{.spec.template.spec.containers[0].image}'
```

```text
log-service:v2
```

---

## Key Takeaway

You changed the behavior of the application (feature flag) and secured it (secret) **without changing the application code**.
This is exactly what we want.

# Step 9 – Helm: The Package Manager for Kubernetes

> Background: [Helm: charts, releases and values](./concepts.md#helm-charts-releases-and-values), [supply chain: pinning and the Bitnami change](./concepts.md#supply-chain-pinning-and-the-bitnami-change).

> **Optional (for fast finishers).** This step is not needed for Days 3 and 4 (they install their own charts with exact instructions). Do it if you finished Step 8 early.

## Concept

Imagine if to install `nginx` on Linux, you had to manually download the binary, create the systemd unit file, create the user, set up the log directory, and configure the firewall.
That's what using raw Kubernetes manifests feels like for complex applications.

**Helm** is the "apt" or "brew" of Kubernetes.

*   **Chart**: The package (like a `.deb` or `.rpm`). Contains all the YAML templates.
*   **Release**: An installed instance of a chart.
*   **Repository**: Where charts are stored: a classic Helm repository (`helm repo add`), or an OCI registry (`oci://...`), like the one used below.

---

## 0. Prerequisites

**Requires Helm 4 or later** (`helm version` should print `v4.x`). Check:

```bash
helm version
```

If not installed (or older), refer to the [official installation guide](https://helm.sh/docs/intro/install/).

For macOS users (using Homebrew):
```bash
brew install helm
```

---

## 1. Hands-on: Installing Redis

We want a production-style Redis. Writing the YAML for StatefulSets, Services, ConfigMaps, and Secrets would take a while.

Let's use the **Bitnami** chart. But first, a case study.

> **Case study: the Bitnami catalog change (August 2025).**
> For years, Bitnami charts and container images were the default answer to "how do I install X on Kubernetes?". Millions of manifests simply said `image: bitnami/redis:7.2` or installed a chart with no version. In August 2025, Bitnami's owner (Broadcom) announced that the free public catalog would be cut down: versioned images moved to a frozen `bitnamilegacy` repository (no more updates, no more security fixes) and the public repository kept only `latest` tags. Deployments that had been working for years began failing with `ImagePullBackOff`, or silently kept running unpatched images.
>
> The lessons are about **supply chain**, not about Bitnami: (1) you depend on whoever hosts your images and charts, (2) `latest` and unpinned chart versions mean "whatever the publisher decides tomorrow", (3) pin versions (and for critical images, digests) and keep a copy you control.
>
> You can still read the chart source: [https://github.com/bitnami/charts/tree/main/bitnami/redis](https://github.com/bitnami/charts/tree/main/bitnami/redis). Look at the `templates/` directory: you will see the familiar YAML (StatefulSet, Service, ConfigMap) powered by the Go templating language.

Because the public image now only has a `latest` tag, we pin it by **digest** (an immutable content hash) instead.

Bitnami no longer serves its charts from a classic Helm repository (`helm repo add https://charts.bitnami.com/bitnami` is legacy). Since 2024 they are published in an **OCI registry**, the same kind of registry that stores container images, so there is no `helm repo add` step: you refer to the chart by its full `oci://` address.

1.  Look at the chart before installing it:
    ```bash
    helm show chart oci://registry-1.docker.io/bitnamicharts/redis --version 28.3.20
    ```

    You should see `name: redis`, `version: 28.3.20` (the chart version) and `appVersion` (the Redis version it ships).

2.  Which chart versions exist? `helm search repo` only works with classic repositories, not with OCI registries. For an OCI chart, the versions are the **tags** of the chart in the registry: see [hub.docker.com/r/bitnamicharts/redis/tags](https://hub.docker.com/r/bitnamicharts/redis/tags).

3.  Install it (create a Release named `my-db`), with a **pinned chart version**:
    ```bash
    helm install my-db oci://registry-1.docker.io/bitnamicharts/redis --version 28.3.20 \
      --set architecture=standalone \
      --set master.persistence.enabled=false \
      --set image.digest=sha256:94663aefa4f26531c1f63dfe3d0ea175c45a6b70cd3d30323324a86d928532b0
    ```

    * `--version 28.3.20`: the exact chart version (never install a chart without `--version` in anything you care about).
    * `architecture=standalone`: one Redis, no replicas (our laptop is small).
    * `master.persistence.enabled=false`: no disk volume for this demo (data is lost when the Pod goes away).
    * `image.digest=...`: pins the Redis image to one exact build.

    Wait for it:
    ```bash
    kubectl rollout status statefulset/my-db-redis-master
    ```

---

## 2. Hands-on: Connecting to Redis

Helm charts often include "NOTES" that tell you how to connect.
If you missed them, you can always run `helm get notes my-db`.

### 2.1 Get the Password

The password was auto-generated and stored in a Secret. Let's retrieve it:

```bash
export REDIS_PASSWORD=$(kubectl get secret --namespace default my-db-redis -o jsonpath="{.data.redis-password}" | base64 -d)
```

(You can `echo $REDIS_PASSWORD` to see it if you are curious.)

### 2.2 Launch a Client

We will run a temporary pod to act as a client, using the same (pinned) image:

```bash
kubectl run --namespace default redis-client --restart='Never' --env REDIS_PASSWORD=$REDIS_PASSWORD --image registry-1.docker.io/bitnami/redis@sha256:94663aefa4f26531c1f63dfe3d0ea175c45a6b70cd3d30323324a86d928532b0 --command -- sleep infinity
```

Wait for it to be ready:
```bash
kubectl wait --for=condition=ready pod/redis-client
```

### 2.3 Connect and Verify

Log into the client pod:

```bash
kubectl exec --tty -i redis-client -- bash
```

Now, inside the pod, connect using the CLI:

```bash
REDISCLI_AUTH="$REDIS_PASSWORD" redis-cli -h my-db-redis-master
```

You should see a prompt `my-db-redis-master:6379>`.
Try some commands:

```bash
SET mykey "Hello k3d"
GET mykey
quit
```

Exit the pod shell:
```bash
exit
```

---

## 3. Inspecting the Magic

Helm didn't just run a container. It deployed an **architecture**.

Look at what was created:

```bash
kubectl get all -l app.kubernetes.io/instance=my-db
```

You should see:
*   a **StatefulSet** and its Pod (not a Deployment, because databases need stable identity).
*   **Services** (a headless one, and a ClusterIP one).

`get all` does **not** show everything. It skips Secrets, ConfigMaps and PersistentVolumeClaims, which Helm also created:

```bash
kubectl get secret,configmap,pvc -l app.kubernetes.io/instance=my-db
```

You will see the auto-generated password Secret (`my-db-redis`) and the ConfigMaps. (There is no PVC here because we disabled persistence. With persistence on, a PVC would exist, and it would **survive** `helm uninstall`.)

---

## 4. Customizing the Release

We don't want to use defaults forever.
Helm allows customization via **values**.

1.  See default values:
    ```bash
    helm show values oci://registry-1.docker.io/bitnamicharts/redis --version 28.3.20 > default-values.yaml
    ```
    (Open this file. It's huge. These are all the knobs you can turn. Delete it when you are done: `rm default-values.yaml`.)

2.  **Upgrade** the release with a mutable value: give Redis a CPU request and a memory limit (just like Step 5):

    ```bash
    helm upgrade my-db oci://registry-1.docker.io/bitnamicharts/redis --version 28.3.20 --reuse-values \
      --set master.resources.limits.memory=256Mi \
      --set master.resources.requests.cpu=100m
    ```

    `--reuse-values` keeps the values from the first install and adds the new ones. Helm calculates the diff and patches the Kubernetes objects: the StatefulSet rolls the Pod.

3.  Check the effect:

    ```bash
    kubectl rollout status statefulset/my-db-redis-master
    kubectl get pod my-db-redis-master-0 -o jsonpath='{.spec.containers[0].resources}'
    ```

    ```text
    {"limits":{"memory":"256Mi"},"requests":{"cpu":"100m","memory":"256Mi"}}
    ```

4.  Helm remembers every revision, so you can roll back like with Deployments:

    ```bash
    helm history my-db
    helm get values my-db
    ```

    (`helm rollback my-db 1` would go back to revision 1.)

---

## 5. Templating (Under the Hood)

Is Helm magic? No. It's a text rendering engine.
Run this to see exactly what Helm submits to the cluster:

```bash
helm template my-db oci://registry-1.docker.io/bitnamicharts/redis --version 28.3.20 --set architecture=standalone --set master.persistence.enabled=false
```

You will see pure YAML. **This is what you learned all morning.**
Helm just automates the copy-paste-replace for you.

---

## 6. Cleanup

Uninstall the release, and delete the client Pod (it was created with `kubectl run`, so Helm does not know about it and does not remove it):

```bash
helm uninstall my-db
kubectl delete pod redis-client --now
```

(`--now` skips the 30-second grace period: the client runs `sleep` as PID 1, which ignores `SIGTERM`, exactly the situation described in Step 7.)

Everything Helm created is gone: the StatefulSet, Pod, Services, ConfigMaps and the Secret. (A PVC, if you had enabled persistence, would remain until you delete it.)

✅ **Checkpoint**: nothing from this step is left in the cluster:

```bash
helm list
kubectl get pods
```

```text
NAME	NAMESPACE	REVISION	UPDATED	STATUS	CHART	APP VERSION
No resources found in default namespace.
```

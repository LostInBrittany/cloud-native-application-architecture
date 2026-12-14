# Step 4 – Executing Commands in Running Containers

> Background: [inspecting running containers](./concepts.md#inspecting-running-containers-exec-and-ephemeral-containers).

![Executing commands](/img/day-2/04-executing-commands-01.jpg)
---
![Executing commands](/img/day-2/04-executing-commands-02.jpg)
---
![Executing commands](/img/day-2/04-executing-commands-03.jpg)
---

## Concept

Sometimes you need to:

* inspect a running container's environment
* debug unexpected behavior (e.g., "why can't I connect to the database?")
* verify that files exist where you expect them

Kubernetes allows this via `kubectl exec`, but remember: it is a **diagnostic tool**, not an operational workflow. If you are ssh-ing into containers to fix things, you are doing it wrong.

---

## Hands-on: Debugging `log-service`

We will use `kubectl exec` to inspect the `log-service` you just deployed.

First, get the Pod name:

```bash
kubectl get pods
```

Let's assume your pod is named `log-service-xxxxx`.

### 1. Verify Environment Variables

We set `LOG_LEVEL=info` in our Deployment. Let's verify it actually exists inside the running process.

```bash
kubectl exec <pod-name> -- env | grep LOG_LEVEL
```

You should see:
```text
LOG_LEVEL=info
```

If you don't see it, your application might be reading defaults instead of configuring itself correctly.

### 2. Verify Local Connectivity

Is the application actually listening on port 8080?
From *inside* the container, we can try to call it.

```bash
kubectl exec <pod-name> -- wget -qO- localhost:8080
```

*   `wget`: A simple command-line downloader (included in Alpine images).
*   `-qO-`: "Quiet" mode, print output to stdout.

You should see the JSON response from your service.
This proves that the **process is up and binding to the correct port**, ruling out network firewall issues.

### 3. Explore the Filesystem

Did our code actually get copied correctly?

```bash
kubectl exec <pod-name> -- ls -l /app
```

You should see `server.js`, `package.json`, `package-lock.json` and the `node_modules` directory:

```text
total 48
drwxr-xr-x   70 root     root          4096 Dec 13 20:26 node_modules
-rw-r--r--    1 root     root         34877 Dec 13 20:24 package-lock.json
-rw-r--r--    1 root     root           273 Dec 13 20:24 package.json
-rw-r--r--    1 root     root          1188 Dec 13 20:24 server.js
```

(The dates and sizes will differ on your machine; the four names are what matters.)

---

## Interactive Shell

Sometimes running single commands isn't enough. You can open an interactive shell:

```bash
kubectl exec -it <pod-name> -- sh
```

*   `-i`: Interactive (pass stdin)
*   `-t`: Allocate a TTY (terminal)

Inside the container, check who you are and what is running:

```sh
# inside the container
id
ps aux
exit
```

`id` shows `uid=1000(node)`: our Dockerfile ends with `USER node`, so the process does **not** run as root. Many images do run as root by default, so always check. `ps aux` shows `node server.js` as PID 1: the container is just one process.

---

## Aside: Debugging a Container With No Shell

Our image is based on Alpine, so it has `sh` and `wget`. Hardened images (distroless, scratch) have **no shell at all**, and `kubectl exec` cannot help. For that case, Kubernetes can attach a temporary **ephemeral container** with your own tools to a running Pod:

```bash
kubectl debug -it <pod-name> --image=busybox:1.38 --target=log-service --profile=general
```

* `--image=busybox:1.38`: the toolbox image (pinned, like every image in this course).
* `--profile=general`: the debugging profile to use. Without it, kubectl 1.3x prints a deprecation warning about the `legacy` profile (the default for now).
* `--target=log-service`: share the process namespace of the `log-service` container, so you can see its processes. The Pod also shares one network namespace, so `wget -qO- localhost:8080` reaches the app.

Try `ps aux` and `wget -qO- localhost:8080` in the debug shell, then `exit`. The application container was never touched or restarted.

---

## Key Takeaway

> `kubectl exec` allows you to verify **runtime reality** vs **deployment theory**.

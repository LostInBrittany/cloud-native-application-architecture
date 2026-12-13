# Day 4 Final Challenge: The Production Incident

> Background: [triage and root cause analysis](./concepts.md#triage-and-root-cause-analysis), [the incident report and the blameless postmortem](./concepts.md#the-incident-report-and-the-blameless-postmortem).

## Scenario: Friday Afternoon, 4:47 PM

You're the on-call engineer for **CloudMart**, an e-commerce platform. Your phone buzzes with alerts:

```
** ALERT: High error rate on /api/orders endpoint
** ALERT: P95 latency > 10s (SLA: 2s)
** ALERT: Multiple pod restarts in cloudmart namespace
```

Your manager messages you:

> "Customers are complaining they can't complete purchases. The CEO is in a meeting with investors and keeps refreshing the site. Fix this ASAP!"

**Your mission**: Identify all issues, fix them, restore the system to healthy operation, and write the incident report.

**Time and difficulty**: plan for **60–90 minutes** (about 10 minutes of setup, 40–60 minutes of diagnosis and fixes, 15 minutes for the report). Difficulty is intermediate: nothing here is new, but there are several independent problems and some of them only show up under load or after you fix an earlier one.

---

## System Architecture

CloudMart consists of 5 microservices behind an nginx gateway:

```
                          ┌─────────────┐
                          │   Gateway   │  (nginx, entry point)
                          └──────┬──────┘
                                 │
                          ┌──────▼──────┐
                          │ API Service │
                          └──────┬──────┘
                                 │
                    ┌────────────┴────────────┐
                    │                         │
              ┌─────▼──────┐           ┌──────▼─────┐
              │Auth Service│           │   Order    │
              └────────────┘           │  Service   │
                                       └──────┬─────┘
                                              │
                                 ┌────────────┴────────────┐
                                 │                         │
                          ┌──────▼─────┐           ┌───────▼──────┐
                          │  Database  │           │ Notification │
                          │  Service   │           │   Service    │
                          └────────────┘           └──────────────┘
```

**Request flow** (`POST /api/orders`):
1. The gateway receives the user request and forwards it to the API Service
2. The API Service validates the token with the Auth Service
3. The API Service asks the Order Service to create the order
4. The Order Service stores the order in the Database Service
5. The Order Service sends a notification through the Notification Service

---

## What You Have

### Tools

- **`kubectl`** – your primary tool
- **Standard tools** (`curl`, `grep`, a text editor, `docker`)
- The cluster has **no** Prometheus, Loki, Tempo or Grafana. `kubectl get`, `describe`, `logs` and `exec` are enough to solve everything. (`kubectl top pods` works too, k3s bundles metrics-server.)

### Services

All service code is in `services/day-4/broken-production/`:
- `api-service/` – Node.js API orchestrator
- `auth-service/` – Node.js authentication
- `order-service/` – Node.js order processing
- `database-service/` – simple in-memory "database"
- `notification-service/` – webhook simulator

The gateway is plain `nginx` configured through a ConfigMap in its manifest.

### Manifests

Kubernetes manifests are in `k8s/day-4/broken-production/`:
- `01-namespace.yaml`
- `02-api-service.yaml`
- `03-auth-service.yaml`
- `04-order-service.yaml`
- `05-database-service.yaml`
- `06-notification-service.yaml`
- `07-gateway.yaml`
- `load-test.sh` – traffic generator you will use in Phase 4

---

## 1. Prepare the Environment

The challenge runs on its own clean cluster. Deleting `day4` first is **required**: two clusters would compete for the RAM of your Docker VM.

```bash
# 1. Delete the Day 4 cluster
k3d cluster delete day4

# 2. Create a fresh cluster for the incident
k3d cluster create brokenprod --image rancher/k3s:v1.37.3-k3s1 --agents 2
```

Build the service images and import them into the new cluster:

```bash
# 3. Build the five challenge images (from the repository root)
scripts/build-all.sh 4-challenge

# 4. Import them into the brokenprod cluster
scripts/import-day.sh 4-challenge brokenprod
```

Count about 5 minutes for steps 1 to 4 (cold, on a laptop that already has the base image).

---

## 2. Deploy the Broken System

```bash
# 1. Deploy the whole stack (files apply in alphabetical order; the gateway is last
#    on purpose: nginx resolves its upstream name when it starts)
kubectl apply -f k8s/day-4/broken-production/

# 2. Watch what happens (wait about 1 minute)
kubectl get pods -n cloudmart --watch
```

**Verify the broken state.** Open a port-forward to the gateway in a second terminal (port 9090, because 8080 is used by other tools on many laptops):

```bash
kubectl port-forward -n cloudmart svc/gateway 9090:80
```

Then try to place an order:

```bash
curl -v -X POST http://localhost:9090/api/orders \
  -H "Content-Type: application/json" \
  -d '{"item": "laptop", "quantity": 1}'
```

It will not work. Connection refused? 502? 500? Timeout? The exact symptom changes as you fix things, which is part of the exercise.

---

## 3. Your Tasks

### Phase 1: Triage (Identify All Issues)

Use your debugging skills from Days 1-3, with `kubectl` only:

1. **Which components are unhealthy?** Pod status, restarts, Events (`kubectl describe`).
2. **What errors are being logged?** `kubectl logs` (and `--previous` for pods that restarted).
3. **Are requests reaching each service?** Services, EndpointSlices, environment variables.
4. **Are there resource issues?** Limits, `kubectl top pods`, termination reasons.

**Document every issue you find** as you go. There are several independent problems, and some are hidden behind others.

---

### Phase 2: Root Cause Analysis

For each issue, determine:
- **Symptom**: What is failing?
- **Root cause**: Why is it failing?
- **Impact**: How does this affect users?
- **Fix**: What needs to change?

**Example** (not part of this system):
```
Issue #1:
  Symptom: Pod stuck in Pending
  Root cause: The container requests 8 CPUs, no node has that much
  Impact: Service unavailable
  Fix: Lower the CPU request to what the service really needs
```

---

### Phase 3: Fix Everything

1. **Fix one issue at a time**
2. **Apply the fix**: edit the manifest and `kubectl apply -f ...`
3. **Verify the fix**: check pods, logs, then a real request
4. **Move to the next issue**

When a fix is in the **application code** (not in a manifest), the new image has to reach the cluster. The tag stays `:latest` and the manifests use `imagePullPolicy: IfNotPresent`, so Kubernetes will not pull it again by itself:

```bash
docker build -t <service>:latest services/day-4/broken-production/<service>
k3d image import <service>:latest -c brokenprod
kubectl rollout restart deployment/<service> -n cloudmart
```

**Don't move on until you understand each fix!**

---

### Phase 4: Verify System Health

After all fixes, the system should have:

- All pods **Running and Ready** with 0 new restarts for at least 2 minutes
- **End-to-end requests succeed** in under 2 seconds
- **No errors** in any service log during normal traffic
- **Stable memory** under sustained traffic

**Test the system.** First a quick check:

```bash
for i in {1..20}; do
  curl -s -X POST http://localhost:9090/api/orders \
    -H "Content-Type: application/json" \
    -d "{\"item\": \"item-$i\", \"quantity\": 1}" \
    -w "  Status: %{http_code}, Time: %{time_total}s\n" -o /dev/null
  sleep 1
done
```

Then sustained traffic. This script sends 650 orders through the gateway (about 10 seconds) and prints failures, restarts and memory per pod:

```bash
k8s/day-4/broken-production/load-test.sh
```

Production traffic does not stop after one run, so **run it three times in a row** and compare `kubectl top pods` between runs.

**Success criteria**:
- 20/20 quick requests succeed (HTTP 200) in under 2 seconds
- `load-test.sh` exits successfully on each of the three runs (0 failures)
- No pod restarted during the load tests, and memory does not keep growing from one run to the next
- `curl http://localhost:9090/api/orders` returns the stored orders

---

## 4. Deliverable: the Incident Report

A real incident does not end when the graphs go green. Write `incident-report.md` (one file, in your own words) with this structure:

```markdown
# Incident report: CloudMart order outage

**Author:** <name>    **Date:** <date>    **Duration of the incident:** <start to end>

## Summary
Two or three sentences: what users experienced, and the state of the system now.

## Timeline
| Time (HH:MM) | What I did / observed |
|--------------|-----------------------|
| 14:05        | ...                   |

## Issues
### Issue 1: <short title>
- **Symptom:** what I saw (command and key output)
- **Root cause:** why it happened
- **Fix:** what I changed (file, line, value)
- **Prevention:** what would have stopped this reaching production

### Issue 2: ...

## What I would do differently
Two or three lines on the debugging process itself.
```

**Rubric** (20 points):

| Criterion | Excellent | Acceptable | Weak |
|-----------|-----------|------------|------|
| Issues found and fixed (7 pts) | Every issue found, system healthy under repeated load | Most issues found, system mostly healthy | Several issues missing or only masked |
| Quality of root cause (7 pts) | Explains the mechanism with evidence (log line, event, config value); separates cause from symptom | Correct cause, thin evidence | Describes symptoms only, or "restarted it and it worked" |
| Prevention (6 pts) | Concrete, specific to the cause (probe, limit, validation, test, alert), not generic advice | Reasonable but generic | Missing or "be more careful" |

---

## Hints (Reveal Progressively)

### Hint 1: Start with Pod Status
<details>
<summary>Click for Hint 1</summary>

```bash
kubectl get pods -n cloudmart
```

Look for:
- Statuses other than Running
- High restart counts
- Pods that are Running but not Ready

Start debugging the pod with the most restarts first.
</details>

### Hint 2: Check Service Connectivity
<details>
<summary>Click for Hint 2</summary>

```bash
# For each service, check that it has endpoints
kubectl get endpointslices -n cloudmart

# If a service has no endpoints, compare its selector with the pod labels:
kubectl get svc -n cloudmart -o wide
kubectl get pods -n cloudmart --show-labels
```

Does each Service find the pods it is supposed to route to?
</details>

### Hint 3: Call a Service from Inside the Cluster
<details>
<summary>Click for Hint 3</summary>

A pod can reach services that your laptop cannot. Start a throwaway pod and call a service directly, skipping the services in front of it:

```bash
kubectl run -n cloudmart tmp --rm -it --restart=Never --image=curlimages/curl:8.24.0 -- \
  curl -s http://<service>:<port>/health
```

Which service answers? Which one does not?
</details>

### Hint 4: Check Configuration
<details>
<summary>Click for Hint 4</summary>

```bash
# For each pod, check environment variables
kubectl exec -n cloudmart <pod-name> -- env | grep -E "URL|HOST|PORT|DB"
```

Does every dependency URL match an existing Service name and port?
Does every service have the settings its code expects (read the startup of `server.js`)?
</details>

### Hint 5: Resource Constraints
<details>
<summary>Click for Hint 5</summary>

```bash
kubectl describe pod -n cloudmart <pod-name>
kubectl top pods -n cloudmart
```

Look for:
- The last termination reason of each container
- Resource limits vs actual usage
- Whether the problem only appears after many requests

Does memory grow with the number of requests?
</details>

### Hint 6: Health Probes
<details>
<summary>Click for Hint 6</summary>

For each deployment, check:
- Probe path and port
- Initial delay and period

Do the probes match what the application really exposes?
</details>

### Hint 7: Dependencies, Timeouts and Retries
<details>
<summary>Click for Hint 7</summary>

Read how each service handles failed calls to its dependencies, then compare it with what you would expect from a production-grade client.
</details>

---

## Suggested Debugging Workflow

1. **Get the big picture**:
   ```bash
   kubectl get all -n cloudmart
   ```

2. **Identify the worst offender**:
   ```bash
   kubectl get pods -n cloudmart --sort-by=.status.containerStatuses[0].restartCount
   ```

3. **Dive into that pod**:
   ```bash
   kubectl logs -n cloudmart <pod-name> --tail=100
   kubectl describe pod -n cloudmart <pod-name>
   ```

4. **Fix it, test it, move on**

5. **Once services are stable, test end-to-end, then under load**

6. **Write the report while it is fresh**

---

## Reflection

After completing this challenge:

1. **What was the hardest issue to find? Why?**
2. **Which debugging technique was most valuable?**
3. **If this were a real production incident, what would you do differently?**
4. **What preventive measures could avoid these issues (probes, limits, CI checks, alerts)?**

---

## Congratulations!

If you debugged and fixed the entire system, you've demonstrated:

- Systematic debugging methodology
- Understanding of Kubernetes internals
- Root cause analysis skills
- Production-ready operational thinking

**You're ready to operate cloud native systems in production!**

---

[Next: Step 6 - What We Didn't Cover (And Why)](./step-06-what-we-didnt-cover.md)

# Step 7 – Certification Path & Learning Resources

## Overview

You've completed a comprehensive cloud native architecture module. This page helps you continue with certifications, resources and practical next steps.

**A note on facts.** Prices, validity periods and exam versions change. The figures below were checked on the official Linux Foundation and CNCF pages on **13 December 2026**. Before you buy anything, check the official page again. Where we could not verify a detail, this page says "check the official page" instead of guessing.

---

## 1. Kubernetes Certifications

All hands-on exams below are online, proctored and performance-based: you work in a real terminal, not a multiple-choice form.

### 1.1 KCNA (Kubernetes and Cloud Native Associate) – the recommended first step

**The realistic first certification after this course.**

- **Type:** online, proctored, multiple choice
- **Duration:** 90 minutes
- **Cost:** $250 USD (the page lists a free retake)
- **Validity:** 2 years

Domains: Kubernetes fundamentals, container orchestration, cloud native application delivery, cloud native architecture. It validates the concepts you just practised, without the exam-time pressure of a terminal.

**Go further:** [CNCF KCNA page](https://www.cncf.io/training/certification/kcna/), [Linux Foundation KCNA page](https://training.linuxfoundation.org/certification/kubernetes-and-cloud-native-associate-kcna/)

### 1.2 CKAD (Certified Kubernetes Application Developer)

**The natural hands-on step for developers.**

**What it covers:**
- Core concepts (Pods, Deployments, Services)
- Configuration (ConfigMaps, Secrets, SecurityContexts)
- Multi-container Pods
- Observability (probes, logging, monitoring)
- Pod design (labels, selectors, Jobs, CronJobs)
- Services and networking (NetworkPolicies, Gateway API / Ingress)

**Format (checked 2026-12-13):**
- **Duration:** 2 hours
- **Cost:** $445 USD for the exam, with one retake included
- **Validity:** 2 years
- **Exam version:** based on Kubernetes v1.37
- **Prerequisites:** none
- Passing scores and the exact curriculum change; read them on the official page and in the curriculum repository.

**Why start here as a developer?**
- It matches this module's content (application-focused)
- It is practical and hands-on
- It is recognised by employers

**Preparation time:** several weeks of focused practice, depending on your experience.

**Go further:**
- [Linux Foundation CKAD page](https://training.linuxfoundation.org/certification/certified-kubernetes-application-developer-ckad/)
- [CKAD curriculum](https://github.com/cncf/curriculum)
- [Kubernetes documentation](https://kubernetes.io/docs/) (allowed during the exam, check the official candidate handbook for the exact rules)

**Practice platforms:**
- [Killer.sh](https://killer.sh/) – exam simulator (check the exam page to see whether a session is included with your registration)
- [KodeKloud](https://kodekloud.com/)
- [Pluralsight](https://www.pluralsight.com/) (A Cloud Guru is now part of Pluralsight)

**Exam tips:**
1. **Speed matters:** you have only a few minutes per task
2. **Use kubectl shortcuts:** aliases, imperative commands, `--dry-run=client -o yaml`
3. **Know the docs:** practise finding things on kubernetes.io quickly
4. **Manage time:** do the easy tasks first, flag the hard ones
5. **Know vim basics:** you edit YAML in the terminal

**Key skills to master:**
```bash
# Imperative commands (faster than writing YAML)
kubectl run nginx --image=nginx --port=80 --dry-run=client -o yaml > pod.yaml
kubectl create deployment web --image=nginx --replicas=3 --dry-run=client -o yaml > deploy.yaml
kubectl expose deployment web --port=80 --target-port=8080 --type=ClusterIP

# Quick edits
kubectl edit deployment web
kubectl set image deployment/web nginx=nginx:1.30-alpine

# Debugging
kubectl describe pod mypod
kubectl logs mypod -f
kubectl exec -it mypod -- /bin/sh

# Useful aliases (add to ~/.bashrc)
alias k=kubectl
alias kgp='kubectl get pods'
alias kgd='kubectl get deployments'
export do="--dry-run=client -o yaml"
```

---

### 1.3 CKA (Certified Kubernetes Administrator)

**For platform engineers and SREs.**

**What it covers:**
- Cluster architecture, installation and configuration
- Workloads and scheduling
- Services and networking
- Storage
- Troubleshooting
- Cluster maintenance (upgrades, etcd backups)

**Format (checked 2026-12-13):**
- **Duration:** 2 hours
- **Cost:** $445 USD for the exam, with one retake included
- **Validity:** 2 years
- **Exam version:** based on Kubernetes v1.37
- **Prerequisites:** none

**When to take CKA:**
- You want to manage clusters, not just deploy applications
- You are interested in platform or infrastructure roles

**Key differences from CKAD:** more cluster administration (etcd, kubeadm, networking), less application design.

**Go further:**
- [Linux Foundation CKA page](https://training.linuxfoundation.org/certification/certified-kubernetes-administrator-cka/)
- [Kubernetes The Hard Way](https://github.com/kelseyhightower/kubernetes-the-hard-way)

---

### 1.4 CKS (Certified Kubernetes Security Specialist)

**Advanced security certification.**

**Prerequisite:** you must have passed the CKA before attempting CKS (stated on the official page).

**What it covers:**
- Cluster setup and hardening (CIS benchmarks, RBAC, ServiceAccounts, NetworkPolicies)
- System hardening (AppArmor, seccomp)
- Minimising microservice vulnerabilities (SecurityContexts, Pod Security Standards)
- Supply chain security (image scanning, signing)
- Monitoring, logging and runtime security (Falco, audit logs)

Much of the Day 4 hardening, RBAC and NetworkPolicy work is a first taste of this domain.

**Format (checked 2026-12-13):**
- **Duration:** 2 hours
- **Cost:** $445 USD for the exam
- **Validity:** 2 years
- **Exam version:** based on Kubernetes v1.37

**Go further:** [Linux Foundation CKS page](https://training.linuxfoundation.org/certification/certified-kubernetes-security-specialist/)

---

### 1.5 KCSA (Kubernetes and Cloud Native Security Associate)

A multiple-choice, entry-level security exam.

- **Duration:** 90 minutes, online, proctored
- **Cost:** $250 USD (checked 2026-12-13)
- **Validity:** 2 years

A sensible companion to KCNA, and a stepping stone towards CKS.

**Go further:** [Linux Foundation KCSA page](https://training.linuxfoundation.org/certification/kubernetes-and-cloud-native-security-associate-kcsa/)

---

### 1.6 CKNE (Certified Kubernetes Network Engineer) – new

CKNE is the newest Kubernetes-track exam, focused on networking for Kubernetes and cloud native platforms. It launched in late 2026, and registration is open on the CNCF page (checked 2026-12-14).

- **Format:** online, proctored, performance-based, 120 minutes
- **Cost:** $445 USD with one reattempt included (CNCF page, checked 2026-12-13)
- **Validity and exam Kubernetes version:** not stated on the CNCF page; check the official page

**Go further:** [CNCF CKNE page](https://www.cncf.io/training/certification/ckne/)

---

### 1.7 Certification Comparison

| Cert | Focus | Format | Cost (USD, exam only) | Prerequisites |
|------|-------|--------|-----------------------|---------------|
| **KCNA** | Cloud native fundamentals | Multiple choice | $250 | None |
| **KCSA** | Security fundamentals | Multiple choice | $250 | None |
| **CKAD** | Application development | Hands-on | $445 | None |
| **CKA** | Cluster administration | Hands-on | $445 | None |
| **CKS** | Security | Hands-on | $445 | Passed CKA |
| **CKNE** | Networking | Hands-on | $445 | No formal prerequisite; CKA-level experience helps |

**Suggested path for developers:** KCNA, then CKAD, then CKA, then CKS if you specialise in security.

**Suggested path for platform and operations:** KCNA, then CKA, then CKAD, then CKS or CKNE depending on your focus.

---

## 2. Kubestronaut and Golden Kubestronaut

CNCF recognises people who hold a set of certifications at the same time.

- **Kubestronaut:** the six Kubernetes-track certifications: CKA, CKAD, CKS, KCNA, KCSA and CKNE.
- **Change from 15 February 2027:** according to the official programme page, CKNE becomes required for Kubestronaut (and for Golden Kubestronaut) from that date. If you plan to apply, check the page for how this affects people who already hold the status.
- **Golden Kubestronaut:** all Kubestronaut certifications, plus PCA, ICA, CCA, CAPA, CGOA, CBA, OTCA, KCA, CNPA, CNPE and the Linux Foundation's LFCS. The page says new CNCF certifications are added to the Golden requirements as they are introduced.

These are long-term goals, not something to aim at right after this course.

**Go further:**
- [Kubestronaut and Golden Kubestronaut programmes (Linux Foundation)](https://training.linuxfoundation.org/resources/kubestronaut-program/)
- [CNCF Kubestronaut FAQ](https://www.cncf.io/training/kubestronaut/kubestronaut-faq/)

---

## 3. Other Relevant Certifications

### 3.1 Cloud Provider Certifications

Each major cloud has certifications that cover its managed Kubernetes (EKS, GKE, AKS): AWS (for example Solutions Architect), Google Cloud (for example Professional Cloud Architect) and Microsoft Azure (for example Azure Solutions Architect Expert). Prices and exam codes change often, so check each provider's official certification page.

**When to pursue cloud certs:**
- Your organisation uses a specific cloud provider
- You want to understand managed Kubernetes
- You need broader cloud architecture knowledge

---

### 3.2 Specialised Cloud Native Certifications

Beyond the Kubernetes track, CNCF and the Linux Foundation offer exams for individual projects and practices:

- **PCA** (Prometheus Certified Associate): monitoring and observability
- **ICA** (Istio Certified Associate): service mesh
- **CGOA** (GitOps Certified Associate): GitOps practices (Argo CD, Flux). It is a paid, multiple-choice exam: $250 USD according to the CNCF page, checked 2026-12-13. It is **not** free.
- **OTCA** (OpenTelemetry Certified Associate): the telemetry standard you used on Day 3
- **CNPA** (Certified Cloud Native Platform Associate): platform engineering, entry level. Check the official page for price and format.
- **CNPE** (Certified Cloud Native Platform Engineer): advanced, performance-based, 120 minutes, $445 USD with one retake (CNCF page, checked 2026-12-13). Targets experienced platform engineers; its domains include GitOps, platform APIs, observability and security.

**Go further:**
- [CNCF certification catalogue](https://www.cncf.io/training/certification/)
- [CNCF CGOA page](https://www.cncf.io/training/certification/cgoa/)
- [CNCF CNPE page](https://www.cncf.io/training/certification/cnpe/)

### 3.3 AI-related certifications

CNCF is growing its AI offering, but as of 13 December 2026 we found no official page for an AI-specific *personal* certification exam with a published date or price. Treat any announced AI exam as "announced" until the CNCF and Linux Foundation certification pages list it. Don't confuse it with the **Certified Kubernetes AI Conformance** programme, which certifies *platforms*, not people.

**Go further:**
- [CNCF certification catalogue](https://www.cncf.io/training/certification/) (check for new AI exams)
- [Kubernetes AI Conformance programme](https://github.com/cncf/k8s-ai-conformance)

---

## 4. Books & Reading

### 4.1 Kubernetes Fundamentals

**"Kubernetes: Up & Running" by Kelsey Hightower, Brendan Burns, Joe Beda**
- Practical, hands-on introduction

**"Kubernetes in Action" by Marko Lukša**
- Comprehensive deep dive, with good explanations of internals

**"The Kubernetes Book" by Nigel Poulton**
- Concise and practical, regularly updated

---

### 4.2 Cloud Native Architecture

**"Building Microservices" by Sam Newman**
- Microservices patterns and trade-offs

**"Designing Data-Intensive Applications" by Martin Kleppmann**
- Distributed systems: consistency, replication, partitioning (advanced, but worth it)

**"Cloud Native Patterns" by Cornelia Davis**
- Resilience, observability and deployment patterns

---

### 4.3 Observability & SRE

**"Observability Engineering" by Charity Majors, Liz Fong-Jones, George Miranda**
- Modern observability practice

**"Site Reliability Engineering" (Google SRE Book)**
- Free online: [sre.google/sre-book/table-of-contents/](https://sre.google/sre-book/table-of-contents/)

**"The Site Reliability Workbook" (Google)**
- Free online: [sre.google/workbook/table-of-contents/](https://sre.google/workbook/table-of-contents/)

---

### 4.4 Security

**"Kubernetes Security and Observability" by Brendan Creane and Amit Gupta**
**"Container Security" by Liz Rice**
- Container fundamentals: namespaces, cgroups, capabilities

---

## 5. Online Courses & Platforms

### 5.1 Interactive Learning

- **KodeKloud** – [kodekloud.com](https://kodekloud.com/): labs and courses for CKAD, CKA and CKS
- **Pluralsight** – [pluralsight.com](https://www.pluralsight.com/): technical courses and skill assessments (it now includes the former A Cloud Guru content)
- **Linux Foundation Training** – [training.linuxfoundation.org](https://training.linuxfoundation.org/): official courses and exam bundles

Subscription prices change; check each site.

### 5.2 Free Resources

- **Kubernetes tutorials** – [kubernetes.io/docs/tutorials/](https://kubernetes.io/docs/tutorials/)
- **CNCF YouTube channel** – [youtube.com/@cncf](https://www.youtube.com/@cncf): KubeCon talks and project deep dives
- **Kubernetes Podcast from Google** – [kubernetespodcast.com](https://kubernetespodcast.com/)

---

## 6. Hands-On Practice

### 6.1 Practice Environments

- **Killercoda** – [killercoda.com](https://killercoda.com/): free browser-based scenarios, no installation
- **k3d / minikube / kind (local):** run Kubernetes on your laptop. This module used k3d, and it is the best option for deep learning.

### 6.2 Practice Projects

**Build a complete application:**
1. A multi-tier app (frontend, backend, database)
2. A CI/CD pipeline (GitHub Actions, then optionally Argo CD)
3. An observability stack (OpenTelemetry, Prometheus, Grafana, Loki, Tempo)
4. Security hardening (NetworkPolicies, Pod Security, RBAC)
5. Autoscaling (HPA, and in-place resize or VPA)

**Example project ideas:**
- URL shortener (Redis + Node.js + a small frontend)
- Task management app (PostgreSQL + any backend)
- Image processing service (object storage + Kubernetes Jobs)

---

## 7. Community & Networking

### 7.1 Join the Community

- **Kubernetes Slack** – [slack.k8s.io](https://slack.k8s.io/): channels such as #kubernetes-users
- **CNCF Slack** – [slack.cncf.io](https://slack.cncf.io/): all CNCF projects
- **Reddit** – [r/kubernetes](https://reddit.com/r/kubernetes): news, questions, discussions

### 7.2 Conferences

**KubeCon + CloudNativeCon** is the main CNCF conference, held in several regions each year. Many talks are free on YouTube after the event, and scholarships are available. Check the official events page for dates and prices.

- [CNCF events](https://events.linuxfoundation.org/)

**Local meetups:** search [meetup.com](https://www.meetup.com/) for "Kubernetes" or "CNCF" plus your city, and look for your local Kubernetes and Cloud Native Community Group.

---

## 8. Career Paths

### 8.1 Roles That Use Kubernetes

| Role | Focus | Useful certifications |
|------|-------|-----------------------|
| Application developer | Building cloud native applications | KCNA, CKAD |
| DevOps engineer | CI/CD, automation, infrastructure as code | CKAD, CKA, CGOA |
| Platform engineer | Internal developer platforms | CKA, CNPA, CNPE |
| Site reliability engineer | Reliability, observability, incident response | CKA, PCA, OTCA |
| Security engineer | Securing clusters and supply chain | KCSA, CKS |
| Cloud architect | Designing cloud native systems | CKA, a cloud provider certification |

We deliberately don't quote salaries: they vary by country, company and year. Use a current local source such as job postings.

### 8.2 Building Your Portfolio

- **GitHub projects:** manifests, Kustomize overlays and Helm charts for real applications, with good READMEs
- **Blog posts:** write about what you learned
- **Contributions:** improve Kubernetes docs, answer questions, help in communities

---

## 9. Your Next 90 Days

### Weeks 1-4: Solidify Fundamentals
- [ ] Review this module's content
- [ ] Redo the exercises without looking at the solutions
- [ ] Keep a personal k3d cluster
- [ ] Deploy a simple 3-tier application

### Weeks 5-8: Prepare for KCNA or CKAD
- [ ] Choose KCNA for a concepts check, or go straight to CKAD
- [ ] Complete the practice labs on your chosen platform
- [ ] Take a practice exam
- [ ] Master kubectl imperative commands

### Weeks 9-12: Certification & Project
- [ ] Schedule and take the exam
- [ ] Build a portfolio project (deploy to GitHub)
- [ ] Write a blog post about your learning journey
- [ ] Join the Kubernetes Slack and introduce yourself

---

## 10. Key Takeaways

**What you've learned in this module:**
- Cloud native fundamentals (containers, orchestration)
- Kubernetes core concepts (Pods, Deployments, Services, Gateway API)
- Production patterns (health probes, resource management, rollouts, scheduling)
- Resilience (timeouts, retries, graceful degradation)
- Observability (logs, metrics, traces with OpenTelemetry, Prometheus, Loki, Tempo, Grafana)
- Security (Pod Security Standards, RBAC, NetworkPolicies)
- Multi-environment configuration (Kustomize)
- Autoscaling and availability (HPA, PDB)

**You are ready to:**
- Deploy applications to Kubernetes
- Debug production issues systematically
- Start preparing for KCNA or CKAD
- Read the project documentation for the topics in Step 6 when you need them

**Remember:**
- Certifications validate knowledge, but **projects prove skills**
- The cloud native ecosystem evolves rapidly, so **keep learning**
- Community matters: **share what you learn, help others**
- Production experience is irreplaceable: **seek opportunities to run real systems**

**Your journey doesn't end here, it's just beginning.** Good luck, and welcome to the cloud native community!

---

[Back to Day 4 Overview](./README.md)

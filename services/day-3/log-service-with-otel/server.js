import express from "express";
import os from "os";
import { trace } from "@opentelemetry/api";

import client from 'prom-client';

// 1. Create Registry
const register = new client.Registry();
client.collectDefaultMetrics({ register });

// 2. Define Custom Metrics (RED: Rate, Errors, Duration)
const httpRequestCounter = new client.Counter({
    name: 'http_requests_total',
    help: 'Total number of HTTP requests',
    labelNames: ['method', 'route', 'status'],
});
register.registerMetric(httpRequestCounter);

const httpRequestDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
});
register.registerMetric(httpRequestDuration);

const app = express();
app.use(express.json({ limit: "1mb" }));

// 3. Middleware to Count and Time
app.use((req, res, next) => {
    const start = process.hrtime.bigint();
    res.on('finish', () => {
        // Only count interesting paths (ignore health checks to reduce noise)
        if (req.path !== '/metrics' && req.path !== '/healthz') {
            // req.route is the route pattern ("/info"), never the raw URL: a bounded label.
            const labels = {
                method: req.method,
                route: req.route?.path ?? "unmatched",
                status: res.statusCode,
            };
            httpRequestCounter.inc(labels);
            httpRequestDuration.observe(labels, Number(process.hrtime.bigint() - start) / 1e9);
        }
    });
    next();
});

// 4. Expose Endpoint
app.get('/metrics', async (req, res) => {
    res.set('Content-Type', register.contentType);
    res.end(await register.metrics());
});

const port = Number(process.env.PORT ?? 8080);
const APP_VERSION = process.env.APP_VERSION ?? "v1";
const LOG_LEVEL = process.env.LOG_LEVEL ?? "info";

// Middleware to log
app.use((req, res, next) => {
    const context = {
        timestamp: new Date().toISOString(),
        msg: "Handling request",
        method: req.method,
        path: req.path,
        hostname: os.hostname(),
        trace_id: trace.getActiveSpan()?.spanContext().traceId,
        version: APP_VERSION,
    };
    console.log(JSON.stringify(context));
    next();
});

const DEPENDENCY_URL = process.env.DEPENDENCY_URL || "http://echo-service:8080/info";

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

// Retry policy
const MAX_RETRIES = 3;            // 1 first attempt + 3 retries
const PER_ATTEMPT_TIMEOUT_MS = Number(process.env.PER_ATTEMPT_TIMEOUT_MS ?? 1000);
const OVERALL_DEADLINE_MS = Number(process.env.OVERALL_DEADLINE_MS ?? 3000);

// Thrown when the overall budget is spent. It is never retried.
class DeadlineExceededError extends Error {
    constructor() {
        super(`Overall deadline of ${OVERALL_DEADLINE_MS}ms exceeded`);
        this.name = "DeadlineExceededError";
    }
}

// Helper: Fetch with Retry.
// - one fresh AbortSignal.timeout() per attempt (a signal that has fired cannot be reused)
// - one overall deadline for the whole call, retries and backoff included
async function fetchWithRetry(url, options = {}) {
    const deadline = Date.now() + OVERALL_DEADLINE_MS;
    let lastError;

    for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) throw new DeadlineExceededError();

        try {
            const response = await fetch(url, {
                ...options,
                signal: AbortSignal.timeout(Math.min(PER_ATTEMPT_TIMEOUT_MS, remaining)),
            });

            if (response.ok) {
                console.log(`Dependency call succeeded on attempt #${attempt}`);
                return response;
            }

            // Client errors (4xx): retrying will not help, give the answer back
            if (response.status >= 400 && response.status < 500) return response;

            await response.body?.cancel(); // free the connection before retrying
            lastError = new Error(`Server returned ${response.status}`);
        } catch (error) {
            lastError = error; // per-attempt timeout, connection error...
        }

        if (attempt > MAX_RETRIES) break; // no retries left

        // Exponential backoff (100, 200, 400 ms) + jitter (0-50 ms) against thundering herds
        const delay = 100 * 2 ** (attempt - 1) + Math.floor(Math.random() * 50);
        if (Date.now() + delay >= deadline) throw new DeadlineExceededError();

        console.warn(`Attempt #${attempt} failed: ${lastError.message}. Retrying in ${delay}ms...`);
        await sleep(delay);
    }
    throw lastError;
}

app.all("*", async (req, res) => {
    let dependencyInfo = null;

    try {
        console.log(`Calling dependency: ${DEPENDENCY_URL}`);

        // OTel handles Context Propagation automatically with fetch/HTTP
        const response = await fetchWithRetry(DEPENDENCY_URL);
        if (response.ok) {
            dependencyInfo = await response.json();
        } else {
            dependencyInfo = { error: `Dependency returned ${response.status}` };
        }
    } catch (error) {
        if (error.name === 'DeadlineExceededError') {
            console.warn("Dependency call gave up: overall deadline exceeded");
            dependencyInfo = { error: "upstream_dependency_deadline_exceeded", degraded: true };
        } else if (error.name === 'TimeoutError') {
            console.warn("Dependency call timed out");
            dependencyInfo = { error: "upstream_dependency_timeout", degraded: true };
        } else {
            console.error("Dependency call failed:", error.message);
            dependencyInfo = { error: error.message };
        }
    }

    res.json({
        message: "Hello from log-service",
        received: {
            method: req.method,
            path: req.path,
            headers: req.headers
        },
        enrichment: dependencyInfo,
        environment: {
            hostname: os.hostname(),
            version: APP_VERSION,
            logLevel: LOG_LEVEL
        }
    });
});

const server = app.listen(port, () => {
    console.log(`log-service starting on port ${port} (version: ${APP_VERSION})`);
});

// Graceful shutdown. The OpenTelemetry register hook has its own SIGTERM handler that
// flushes the spans but never exits, so we stop the HTTP server and exit ourselves
// (otherwise Kubernetes waits the full grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => setTimeout(() => process.exit(0), 300)); // short delay: let OTel flush
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

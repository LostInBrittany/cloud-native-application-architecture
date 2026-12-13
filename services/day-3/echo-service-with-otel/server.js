import express from "express";
import os from "os";
import { trace } from "@opentelemetry/api";

import client from 'prom-client';

// 1. Create Registry
const register = new client.Registry();
client.collectDefaultMetrics({ register }); // CPU, Memory, etc.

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
app.use(express.urlencoded({ extended: true }));
app.use((req, _res, next) => {

    console.log(
        JSON.stringify({
            timestamp: new Date().toISOString(),
            msg: "Handling request",
            method: req.method,
            path: req.path,
            hostname: os.hostname(),
            trace_id: trace.getActiveSpan()?.spanContext().traceId,
        })
    );
    next();
});


// CHAOS MONKEY
const FLAKY_RATE = Number(process.env.FLAKY_RATE ?? 0.5); // probability of failure (0 to 1)

app.use((req, res, next) => {
    // Never fail the health probes: a flaky app is not a dead app
    if (req.path === "/healthz" || req.path === "/readyz") return next();

    if (Math.random() < FLAKY_RATE) {
        console.log(
            JSON.stringify({
                timestamp: new Date().toISOString(),
                msg: "💥 Simulating chaos failure (500)",
                method: req.method,
                path: req.path,
                hostname: os.hostname(),
                trace_id: trace.getActiveSpan()?.spanContext().traceId,
            })
        );
        return res.status(500).json({ error: "Internal Server Error (Simulated)" });
    }
    next();
});

// SIMULATE LATENCY
const SIMULATE_DELAY_MS = Number(process.env.SIMULATE_DELAY_MS ?? 0);

app.use((req, res, next) => {
    if (SIMULATE_DELAY_MS > 0) {
        // console.log(`Simulating delay of ${SIMULATE_DELAY_MS}ms...`);
        setTimeout(next, SIMULATE_DELAY_MS);
    } else {
        next();
    }
});

const port = Number(process.env.PORT ?? 8080);

const APP_NAME = process.env.APP_NAME ?? "echo-service";
const APP_VERSION = process.env.APP_VERSION ?? "dev";
const FEATURE_FLAG_X = process.env.FEATURE_FLAG_X ?? "off";

/**
 * Health endpoint (for k8s probes later)
 */
app.get("/healthz", (_req, res) => {
    res.status(200).send("ok");
});

/**
 * Instance / runtime info (useful to show scaling and ephemeral instances)
 */
app.get("/info", (_req, res) => {
    res.json({
        app: { name: APP_NAME, version: APP_VERSION },
        runtime: {
            node: process.version,
            pid: process.pid,
            hostname: os.hostname(),
            uptimeSeconds: Math.floor(process.uptime())
        }
    });
});

/**
 * Safe config view (demonstrates config outside image)
 */
app.get("/config", (_req, res) => {
    res.json({
        APP_NAME,
        APP_VERSION,
        FEATURE_FLAG_X
    });
});

/**
 * Echo endpoint (simple smoke test, useful for curl)
 */
app.post("/echo", (req, res) => {
    res.json({
        received: req.body,
        meta: {
            method: req.method,
            path: req.path,
            hostname: os.hostname(),
            timestamp: new Date().toISOString()
        }
    });
});

const server = app.listen(port, () => {
    // Intentionally log config at startup (safe subset only)
    console.log(
        JSON.stringify(
            {
                msg: "service started",
                port,
                APP_NAME,
                APP_VERSION,
                FEATURE_FLAG_X,
                SIMULATE_DELAY_MS
            },
            null,
            2
        )
    );
});

// Graceful shutdown. The OpenTelemetry register hook has its own SIGTERM handler that
// flushes the spans but never exits, so we stop the HTTP server and exit ourselves
// (otherwise Kubernetes waits the full grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => setTimeout(() => process.exit(0), 300)); // short delay: let OTel flush
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

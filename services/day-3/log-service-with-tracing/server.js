import express from "express";
import os from "os";

const app = express();
app.use(express.json({ limit: "1mb" }));

const port = Number(process.env.PORT ?? 8080);
const APP_VERSION = process.env.APP_VERSION ?? "v1";
const LOG_LEVEL = process.env.LOG_LEVEL ?? "info";

// Middleware to log every request
// Middleware to log every request
app.use((req, res, next) => {
    // 1. Get or Generate Trace ID
    const traceId = req.headers['x-request-id'] || crypto.randomUUID();

    // Attach traceId to request object for use in route handlers
    req.traceId = traceId;

    const context = {
        timestamp: new Date().toISOString(),
        msg: "Handling request",
        traceId: traceId,
        method: req.method,
        path: req.path,
        hostname: os.hostname(),
        version: APP_VERSION,
        // headers: req.headers, // Optional: reduce noise
    };

    // Log to stdout (standard way in K8s)
    console.log(JSON.stringify(context));

    next();
});


// Mock dependency URL (in K8s this would be the service DNS)
const DEPENDENCY_URL = process.env.DEPENDENCY_URL || "http://echo-service:8080/info";

app.all("*", async (req, res) => {
    let dependencyInfo = null;

    try {
        console.log(`Calling dependency: ${DEPENDENCY_URL}`);

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 1000); // 1s timeout

        try {
            const response = await fetch(DEPENDENCY_URL, {
                signal: controller.signal,
                headers: {
                    'X-Request-ID': req.traceId // <--- Use ID from middleware
                }
            });
            if (response.ok) {
                dependencyInfo = await response.json();
            } else {
                dependencyInfo = { error: `Dependency returned ${response.status}` };
            }
        } finally {
            clearTimeout(timeoutId);
        }
    } catch (error) {
        if (error.name === 'AbortError') {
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
            query: req.query,
            body: req.body,
            headers: req.headers
        },
        enrichment: dependencyInfo, // The data from the slow service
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

// Graceful shutdown: Node runs as PID 1 in the container and ignores SIGTERM by default,
// so stop the HTTP server and exit ourselves (otherwise Kubernetes waits the full
// grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

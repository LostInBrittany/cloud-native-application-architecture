import express from "express";
import os from "os";

const app = express();
app.use(express.json({ limit: "1mb" }));
app.use((req, _res, next) => {
    console.log(
        JSON.stringify({
            msg: "request",
            method: req.method,
            path: req.path,
            hostname: os.hostname(),
            timestamp: new Date().toISOString()
        })
    );
    next();
});


const port = Number(process.env.PORT ?? 8080);

const APP_NAME = process.env.APP_NAME ?? "service-a";
const APP_VERSION = process.env.APP_VERSION ?? "dev";
const FEATURE_FLAG_X = process.env.FEATURE_FLAG_X ?? "off";
const SERVICE_B_URL = process.env.SERVICE_B_URL ?? "http://service-b:8080";

/**
 * Health endpoint (for k8s probes later)
 */
app.get("/healthz", (_req, res) => {
    res.status(200).send("ok");
});

/**
 * Instance / runtime info (useful to show scaling and ephemeral instances)
 */
app.get("/info", async (_req, res) => {

    const runtime = {
        node: process.version,
        pid: process.pid,
        hostname: os.hostname(),
        uptimeSeconds: Math.floor(process.uptime())
    };

    let serviceBResponse;
    try {
        const response = await fetch(`${SERVICE_B_URL}/info`);
        serviceBResponse = await response.json();
    } catch (error) {
        console.error("Failed to fetch service-b info:", error);
        serviceBResponse = { error: "Failed to fetch service-b info" };
    }

    res.json({
        app: { name: APP_NAME, version: APP_VERSION },
        runtime,
        serviceB: serviceBResponse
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
                FEATURE_FLAG_X
            },
            null,
            2
        )
    );
});

// Graceful shutdown: Node runs as PID 1 in the container and ignores SIGTERM by default,
// so stop the HTTP server and exit ourselves (otherwise Kubernetes waits the full
// grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

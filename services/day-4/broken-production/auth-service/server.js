import express from 'express';

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());

// Session cache: keeps the data of every validated token
const tokenCache = [];

// Health endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'auth-service',
        cacheSize: tokenCache.length
    });
});

// Validate token endpoint
app.post('/auth/validate', (req, res) => {
    const token = req.body.token || 'anonymous';

    console.log(`Validating token: ${token.substring(0, 10)}...`);

    tokenCache.push({
        token: token,
        timestamp: Date.now(),
        userId: `user-${Math.random().toString(36).substring(7)}`,
        sessionData: Buffer.alloc(1024 * 100, 1), // ~100KB of session data
        metadata: {
            ip: '10.0.0.1',
            userAgent: 'CloudMart-Client/1.0',
            permissions: ['read', 'write', 'admin']
        }
    });

    // Always return valid (simple auth for demo)
    res.json({
        valid: true,
        userId: `user-${Math.random().toString(36).substring(7)}`,
        cacheSize: tokenCache.length,
        message: 'Token validated successfully'
    });
});

// Debug endpoint to see memory usage
app.get('/debug/memory', (req, res) => {
    const usage = process.memoryUsage();
    res.json({
        cacheEntries: tokenCache.length,
        memoryUsage: {
            rss: `${Math.round(usage.rss / 1024 / 1024)}MB`,
            heapTotal: `${Math.round(usage.heapTotal / 1024 / 1024)}MB`,
            heapUsed: `${Math.round(usage.heapUsed / 1024 / 1024)}MB`,
            external: `${Math.round(usage.external / 1024 / 1024)}MB`
        }
    });
});

const server = app.listen(PORT, () => {
    console.log(JSON.stringify({
        msg: 'Auth Service started',
        port: PORT
    }));
});

// Graceful shutdown: Node runs as PID 1 in the container and ignores SIGTERM by default,
// so stop the HTTP server and exit ourselves (otherwise Kubernetes waits the full
// grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

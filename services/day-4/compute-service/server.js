const express = require('express');
const app = express();

const port = Number(process.env.PORT ?? 8080);
const APP_VERSION = process.env.APP_VERSION ?? "v1";
const LOG_LEVEL = process.env.LOG_LEVEL ?? "info";

app.get('/health', (req, res) => {
  res.send('OK');
});

app.get('/compute', async (req, res) => {
  const workUnits = parseInt(req.query.work) || 100;
  const start = Date.now();

  // Stop computing if the client goes away (timeout, Ctrl+C, load test ended):
  // otherwise abandoned requests keep burning CPU and the load never decreases.
  // (We listen on res, not req: since Node 16, req emits 'close' as soon as the
  // request is fully read, long before the client leaves.)
  let aborted = false;
  res.on('close', () => { if (!res.writableFinished) aborted = true; });

  let result = 0;
  
  // Break work into chunks that yield control
  async function doWork(remaining) {
    if (remaining <= 0 || aborted) return;
    
    // Do a small chunk of CPU work (non-blocking)
    for (let i = 0; i < 100000; i++) {
      result += Math.sqrt(i);
    }
    
    // Yield control to event loop
    await new Promise(resolve => setImmediate(resolve));
    
    // Continue with remaining work
    await doWork(remaining - 1);
  }
  
  await doWork(workUnits);

  if (aborted) return;

  const duration = Date.now() - start;
  res.json({ result, duration, workUnits });
});

const server = app.listen(port, () => {
    console.log(`compute-service starting on port ${port} (version: ${APP_VERSION})`);
});

// Graceful shutdown: Node runs as PID 1 in the container and ignores SIGTERM by default,
// so stop the HTTP server and exit ourselves (otherwise Kubernetes waits the full
// grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

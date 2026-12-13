import express from 'express';

const app = express();
const PORT = process.env.PORT || 8080;
const DB_NAME = process.env.DB_NAME;
const CHAOS_FAILURE_RATE = parseFloat(process.env.CHAOS_FAILURE_RATE || '0');

app.use(express.json());

if (!DB_NAME) {
    console.error('FATAL: DB_NAME environment variable is required!');
    process.exit(1);
}

// In-memory "database"
const database = {
    name: DB_NAME,
    orders: [],
    initialized: Date.now()
};

console.log(`Database initialized: ${DB_NAME}`);

// Fault injection: randomly fail requests (rate from CHAOS_FAILURE_RATE)
function maybeInjectChaos() {
    if (CHAOS_FAILURE_RATE > 0 && Math.random() < CHAOS_FAILURE_RATE) {
        return true;
    }
    return false;
}

// Health endpoint
app.get('/health', (req, res) => {
    res.json({
        status: 'healthy',
        service: 'database-service',
        database: DB_NAME,
        orderCount: database.orders.length
    });
});

// Store order endpoint
app.post('/store', (req, res) => {
    if (maybeInjectChaos()) {
        console.error('Injected failure: simulated database error');
        return res.status(500).json({
            error: 'Database temporarily unavailable'
        });
    }

    const order = {
        ...req.body,
        storedAt: new Date().toISOString()
    };

    database.orders.push(order);
    console.log(`Order stored: ${order.id}`);

    res.json({
        success: true,
        order: order,
        totalOrders: database.orders.length
    });
});

// Get all orders endpoint
app.get('/orders', (req, res) => {
    if (maybeInjectChaos()) {
        console.error('Injected failure: simulated database error');
        return res.status(500).json({
            error: 'Database temporarily unavailable'
        });
    }

    res.json({
        database: DB_NAME,
        orders: database.orders,
        count: database.orders.length
    });
});

// Get single order
app.get('/orders/:id', (req, res) => {
    if (maybeInjectChaos()) {
        return res.status(500).json({ error: 'Database error' });
    }

    const order = database.orders.find(o => o.id === req.params.id);
    if (!order) {
        return res.status(404).json({ error: 'Order not found' });
    }
    res.json(order);
});

const server = app.listen(PORT, () => {
    console.log(JSON.stringify({
        msg: 'Database Service started',
        port: PORT,
        database: DB_NAME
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

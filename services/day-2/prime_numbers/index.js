let express = require('express');
let app = express();
let latestPrime;

const { Worker } = require('worker_threads');

const worker = new Worker('./prime_numbers.js');
worker.on('message', (msg) => latestPrime = msg);

app.get('/latest', (req,res) => {
  console.log({ latestPrime: latestPrime});
  res.json({ latestPrime: latestPrime});
});


let server = app.listen(process.env.PORT || 8080, function () {
  let host = server.address().address;
  let port = server.address().port;
  console.log('Listening at http://%s:%s', host, port);
});


function state() {
  console.log({latestPrime:latestPrime});
}

setInterval(state, 2500);

// Graceful shutdown: Node runs as PID 1 in the container and ignores SIGTERM by default,
// so stop the HTTP server and exit ourselves (otherwise Kubernetes waits the full
// grace period and then kills the pod).
process.on("SIGTERM", () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 1500).unref();
});

#!/usr/bin/env node
/**
 * Container Atlas Evidence - Fargate Spot Interruption & ALB Deregistration Draining Harness
 *
 * Empirically reproduces the keep-alive socket disconnect and HTTP 502 Bad Gateway burst
 * when ALB deregistration delay exceeds container stopTimeout, followed by the zero-downtime
 * synchronized draining fix.
 *
 * Architecture modeled:
 * - Application Load Balancer with 2 Targets (Target 1: Spot Victim, Target 2: Baseline On-Demand)
 * - Persistent HTTP/1.1 keep-alive client traffic
 */

import http from 'node:http';

function log(msg) {
  const ts = new Date().toISOString().substring(11, 23);
  console.log(`[${ts}] ${msg}`);
}

async function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================================
// EXPERIMENT 1: MISMATCHED TIMERS (Default Configuration)
// ============================================================================
async function runExperimentMismatched() {
  log('======================================================================');
  log('EXPERIMENT 1: MISMATCHED TIMERS (ALB Deregistration Delay > stopTimeout)');
  log('Simulating default ALB deregistration delay (300s -> 5s scale) vs container premature exit (1.5s)');
  log('======================================================================');

  let target1Alive = true;

  // Target 1: Spot Task (Port 8081)
  const target1Server = http.createServer((req, res) => {
    if (!target1Alive) {
      req.socket.destroy();
      return;
    }
    const body = 'SPOT_OK\n';
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(body),
      'Connection': 'keep-alive',
    });
    res.end(body);
  });
  await new Promise((res) => target1Server.listen(8081, '127.0.0.1', res));

  // Target 2: Baseline On-Demand Task (Port 8082)
  const target2Server = http.createServer((req, res) => {
    const body = 'ONDEMAND_OK\n';
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(body),
      'Connection': 'keep-alive',
    });
    res.end(body);
  });
  await new Promise((res) => target2Server.listen(8082, '127.0.0.1', res));

  log('Target 1 (Fargate Spot) listening on 127.0.0.1:8081');
  log('Target 2 (On-Demand Base) listening on 127.0.0.1:8082');

  // ALB Reverse Proxy (Port 8080)
  let target1State = 'HEALTHY'; // HEALTHY, DRAINING, DEREGISTERED
  let alb502Count = 0;
  let alb200Count = 0;
  let roundRobin = 0;

  const albProxy = http.createServer((clientReq, clientRes) => {
    // Check if client is reusing an existing keep-alive socket assigned to Target 1
    const boundTarget = clientReq.socket._boundTarget;
    let chosenTarget = boundTarget;

    if (!chosenTarget) {
      if (target1State === 'HEALTHY') {
        chosenTarget = roundRobin++ % 2 === 0 ? 8081 : 8082;
      } else {
        // Target 1 is DRAINING or DEREGISTERED: New connections route strictly to Target 2
        chosenTarget = 8082;
      }
      clientReq.socket._boundTarget = chosenTarget;
    } else if (chosenTarget === 8081 && target1State === 'DEREGISTERED') {
      // Once deregistration delay finishes, ALB drops Target 1 entirely
      chosenTarget = 8082;
      clientReq.socket._boundTarget = 8082;
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: chosenTarget,
        path: clientReq.url,
        method: clientReq.method,
        headers: clientReq.headers,
        agent: false,
      },
      (proxyRes) => {
        alb200Count++;
        clientRes.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(clientRes);
      }
    );

    proxyReq.on('error', (err) => {
      alb502Count++;
      log(`[ALB Telemetry] Target ${chosenTarget} socket error (${err.code}). Emitting HTTP 502 Bad Gateway.`);
      if (!clientRes.headersSent) {
        clientRes.writeHead(502, { 'Content-Type': 'text/plain' });
        clientRes.end('502 Bad Gateway\n');
      }
    });

    clientReq.pipe(proxyReq);
  });

  await new Promise((res) => albProxy.listen(8080, '127.0.0.1', res));
  log('ALB listening on 127.0.0.1:8080 balancing Targets [8081 (Spot), 8082 (On-Demand)]');

  // Client Traffic Generator
  const clientAgent = new http.Agent({ keepAlive: true, maxSockets: 2 });
  let totalRequests = 0;
  let keepRunning = true;

  const trafficLoop = (async () => {
    while (keepRunning) {
      totalRequests++;
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: 8080,
          path: '/api/v1/orders',
          agent: clientAgent,
        },
        (res) => {
          res.resume();
        }
      );
      req.on('error', () => {});
      await sleep(100); // 10 req/sec
    }
  })();

  // Sequence
  await sleep(1000);
  log('t = 1.0s: AWS SpotInterruption warning received! ECS initiates DeregisterTargets on Target 1.');
  target1State = 'DRAINING';
  log('t = 1.0s: ALB marks Target 1 (Spot) as DRAINING (deregistration delay = 5.0s).');
  log('t = 1.0s: Target 1 container receives SIGTERM.');

  await sleep(1500); // at t = 2.5s, container exits prematurely
  log('t = 2.5s: Target 1 container exits prematurely (stopTimeout expired). Listening socket closed!');
  target1Alive = false;
  target1Server.close();

  await sleep(3500); // at t = 6.0s, deregistration completes
  log('t = 6.0s: ALB deregistration delay concludes. Target 1 fully DEREGISTERED from routing table.');
  target1State = 'DEREGISTERED';

  await sleep(1000);
  keepRunning = false;
  await trafficLoop;
  clientAgent.destroy();
  albProxy.close();
  target2Server.close();

  log('--- Experiment 1 Results ---');
  log(`Total Requests Sent:    ${totalRequests}`);
  log(`HTTP 200 OK:            ${alb200Count}`);
  log(`HTTP 502 Bad Gateway:   ${alb502Count}`);
  const failRate = ((alb502Count / totalRequests) * 100).toFixed(1);
  log(`Failure Rate:           ${failRate}%`);
  log('======================================================================\n');
}

// ============================================================================
// EXPERIMENT 2: SYNCHRONIZED ZERO-DOWNTIME DRAINING
// ============================================================================
async function runExperimentSynchronized() {
  log('======================================================================');
  log('EXPERIMENT 2: SYNCHRONIZED ZERO-DOWNTIME CHOREOGRAPHY');
  log('Configured: ALB deregistration delay (3.0s) <= container stopTimeout (15.0s)');
  log('App injects "Connection: close" on SIGTERM and holds process open until ALB deregisters');
  log('======================================================================');

  let target1Alive = true;
  let target1DrainMode = false;

  // Target 1: Spot Task (Port 8081)
  const target1Server = http.createServer((req, res) => {
    if (!target1Alive) {
      req.socket.destroy();
      return;
    }
    const body = 'SPOT_OK\n';
    const headers = {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(body),
    };
    if (target1DrainMode) {
      // Force client / ALB to close the persistent socket after this response
      headers['Connection'] = 'close';
    } else {
      headers['Connection'] = 'keep-alive';
    }
    res.writeHead(200, headers);
    res.end(body);
  });
  await new Promise((res) => target1Server.listen(8081, '127.0.0.1', res));

  // Target 2: Baseline On-Demand Task (Port 8082)
  const target2Server = http.createServer((req, res) => {
    const body = 'ONDEMAND_OK\n';
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      'Content-Length': Buffer.byteLength(body),
      'Connection': 'keep-alive',
    });
    res.end(body);
  });
  await new Promise((res) => target2Server.listen(8082, '127.0.0.1', res));

  log('Target 1 (Fargate Spot) listening on 127.0.0.1:8081');
  log('Target 2 (On-Demand Base) listening on 127.0.0.1:8082');

  // ALB Reverse Proxy (Port 8080)
  let target1State = 'HEALTHY';
  let alb502Count = 0;
  let alb200Count = 0;
  let roundRobin = 0;

  const albProxy = http.createServer((clientReq, clientRes) => {
    const boundTarget = clientReq.socket._boundTarget;
    let chosenTarget = boundTarget;

    if (!chosenTarget) {
      if (target1State === 'HEALTHY') {
        chosenTarget = roundRobin++ % 2 === 0 ? 8081 : 8082;
      } else {
        chosenTarget = 8082;
      }
      clientReq.socket._boundTarget = chosenTarget;
    } else if (chosenTarget === 8081 && target1State === 'DEREGISTERED') {
      chosenTarget = 8082;
      clientReq.socket._boundTarget = 8082;
    }

    const proxyReq = http.request(
      {
        hostname: '127.0.0.1',
        port: chosenTarget,
        path: clientReq.url,
        method: clientReq.method,
        headers: clientReq.headers,
        agent: false,
      },
      (proxyRes) => {
        alb200Count++;
        // If backend asked to close, clear bound target so next request re-evaluates
        if (proxyRes.headers['connection'] === 'close') {
          clientReq.socket._boundTarget = null;
        }
        clientRes.writeHead(proxyRes.statusCode, proxyRes.headers);
        proxyRes.pipe(clientRes);
      }
    );

    proxyReq.on('error', (err) => {
      alb502Count++;
      log(`[ALB Telemetry] ERROR: Target connection reset (${err.code})!`);
      if (!clientRes.headersSent) {
        clientRes.writeHead(502, { 'Content-Type': 'text/plain' });
        clientRes.end('502 Bad Gateway\n');
      }
    });

    clientReq.pipe(proxyReq);
  });

  await new Promise((res) => albProxy.listen(8080, '127.0.0.1', res));
  log('ALB listening on 127.0.0.1:8080 balancing Targets [8081 (Spot), 8082 (On-Demand)]');

  // Client Traffic Generator
  const clientAgent = new http.Agent({ keepAlive: true, maxSockets: 2 });
  let totalRequests = 0;
  let keepRunning = true;

  const trafficLoop = (async () => {
    while (keepRunning) {
      totalRequests++;
      const req = http.get(
        {
          hostname: '127.0.0.1',
          port: 8080,
          path: '/api/v1/orders',
          agent: clientAgent,
        },
        (res) => {
          res.resume();
        }
      );
      req.on('error', () => {});
      await sleep(100); // 10 req/sec
    }
  })();

  // Sequence
  await sleep(1000);
  log('t = 1.0s: AWS SpotInterruption warning received! ECS initiates DeregisterTargets on Target 1.');
  target1State = 'DRAINING';
  log('t = 1.0s: ALB marks Target 1 (Spot) as DRAINING (deregistration delay = 3.0s).');
  log('t = 1.0s: Target 1 container receives SIGTERM.');

  // Target 1 SIGTERM handler:
  target1DrainMode = true;
  log('t = 1.0s: Target 1 handler active: setting "Connection: close" on active responses.');
  log('t = 1.0s: Target 1 container holds process open during ALB deregistration buffer.');

  await sleep(3000); // at t = 4.0s, deregistration delay ends
  log('t = 4.0s: ALB deregistration delay (3.0s) elapsed! Target 1 fully DEREGISTERED.');
  target1State = 'DEREGISTERED';

  await sleep(1000); // at t = 5.0s, container terminates cleanly
  log('t = 5.0s: Target 1 container finishes all drained work and exits cleanly (exit code 0).');
  target1Alive = false;
  target1Server.close();

  await sleep(1000);
  keepRunning = false;
  await trafficLoop;
  clientAgent.destroy();
  albProxy.close();
  target2Server.close();

  log('--- Experiment 2 Results ---');
  log(`Total Requests Sent:    ${totalRequests}`);
  log(`HTTP 200 OK:            ${alb200Count}`);
  log(`HTTP 502 Bad Gateway:   ${alb502Count}`);
  const failRate = ((alb502Count / totalRequests) * 100).toFixed(1);
  log(`Failure Rate:           ${failRate}%`);
  log('======================================================================');
}

async function main() {
  log('=== Container Atlas: Fargate Spot Connection Draining Reproduction ===');
  await runExperimentMismatched();
  await sleep(1000);
  await runExperimentSynchronized();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

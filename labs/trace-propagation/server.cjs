const http = require('node:http');
const { trace, SpanStatusCode } = require('@opentelemetry/api');

const serviceName = process.env.SERVICE_NAME || 'checkout';
const inventoryUrl = process.env.INVENTORY_URL || 'http://inventory:8080';
const tracer = trace.getTracer('container-atlas-trace-lab');

function log(message, fields = {}) {
  const active = trace.getActiveSpan()?.spanContext();
  process.stdout.write(`${JSON.stringify({
    timestamp: new Date().toISOString(),
    service: serviceName,
    trace_id: active?.traceId,
    span_id: active?.spanId,
    message,
    ...fields,
  })}\n`);
}

function withSpan(name, fn) {
  return tracer.startActiveSpan(name, async (span) => {
    try {
      const value = await fn();
      span.setStatus({ code: SpanStatusCode.OK });
      return value;
    } catch (error) {
      span.recordException(error);
      span.setStatus({ code: SpanStatusCode.ERROR, message: error.message });
      throw error;
    } finally {
      span.end();
    }
  });
}

function callInventory(mode) {
  return new Promise((resolve, reject) => {
    const target = new URL(mode === 'slow' ? '/reserve/slow' : '/reserve', inventoryUrl);
    const request = http.get(target, { timeout: 800 }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => {
        if (response.statusCode >= 400) return reject(new Error(`inventory returned ${response.statusCode}`));
        resolve(JSON.parse(body));
      });
    });
    request.on('timeout', () => request.destroy(new Error('inventory request exceeded 800 ms')));
    request.on('error', reject);
  });
}

const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  const active = trace.getActiveSpan()?.spanContext();
  response.setHeader('x-atlas-trace-id', active?.traceId || 'unavailable');

  if (url.pathname === '/health') {
    response.writeHead(200, { 'content-type': 'text/plain' });
    return response.end('ok\n');
  }

  if (serviceName === 'inventory' && ['/reserve', '/reserve/slow'].includes(url.pathname)) {
    return withSpan('inventory.reserve', async () => {
      const delay = url.pathname === '/reserve/slow' ? 1200 : 30;
      log('reservation lookup started', { delay_ms: delay });
      await new Promise((resolve) => setTimeout(resolve, delay));
      response.writeHead(200, { 'content-type': 'application/json' });
      response.end(JSON.stringify({ reserved: true, service: serviceName }));
      log('reservation lookup completed');
    }).catch((error) => {
      log('request failed', { error: error.message });
      if (!response.headersSent) {
        response.writeHead(500, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: 'inventory failure' }));
      }
    });
  }

  if (serviceName === 'checkout' && ['/checkout', '/checkout/slow'].includes(url.pathname)) {
    return withSpan('checkout.process', async () => {
      const mode = url.pathname === '/checkout/slow' ? 'slow' : 'normal';
      log('checkout started', { mode });
      try {
        const result = await withSpan('checkout.reserve_inventory', () => callInventory(mode));
        response.writeHead(200, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ checkout: 'accepted', inventory: result }));
        log('checkout completed');
      } catch (error) {
        log('inventory call failed', { error: error.message });
        response.writeHead(503, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ checkout: 'unavailable', reason: error.message }));
      }
    }).catch((error) => {
      log('request failed', { error: error.message });
      if (!response.headersSent) {
        response.writeHead(500);
        response.end('internal error\n');
      }
    });
  }

  response.writeHead(404);
  response.end('not found\n');
});

server.listen(8080, '0.0.0.0', () => log('listening', { port: 8080 }));

for (const signal of ['SIGTERM', 'SIGINT']) {
  process.once(signal, () => server.close(() => process.exit(0)));
}

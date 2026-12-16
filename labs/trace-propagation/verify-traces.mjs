const [normalTraceId, slowTraceId] = process.argv.slice(2);
const endpoint = process.env.JAEGER_QUERY_URL || 'http://127.0.0.1:16686';

if (!normalTraceId || !slowTraceId) {
  throw new Error('Pass the normal and slow trace IDs returned by the local service.');
}

async function getTrace(traceId, expectFailure) {
  const url = `${endpoint}/api/v3/traces/${traceId}`;
  let lastError;
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      const response = await fetch(url);
      if (response.ok) {
        const trace = (await response.json()).result;
        try {
          return assertParentChain(flatten(trace), traceId, expectFailure);
        } catch (error) {
          lastError = error;
        }
      } else {
        lastError = new Error(`Jaeger returned HTTP ${response.status} for trace ${traceId}`);
      }
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw lastError || new Error(`Trace ${traceId} was not available in Jaeger`);
}

function flatten(trace) {
  return (trace.resourceSpans || []).flatMap((resourceSpan) => {
    const attributes = Object.fromEntries((resourceSpan.resource.attributes || []).map((item) => [item.key, item.value.stringValue]));
    return (resourceSpan.scopeSpans || []).flatMap((scopeSpan) => (scopeSpan.spans || []).map((span) => ({
      ...span,
      service: attributes['service.name'],
      traceId: span.traceId.toLowerCase(),
      parentSpanId: span.parentSpanId?.toLowerCase(),
      spanId: span.spanId.toLowerCase(),
      attributes: Object.fromEntries((span.attributes || []).map((item) => [item.key, item.value.stringValue ?? item.value.intValue])),
    })));
  });
}

function assertParentChain(spans, traceId, expectFailure) {
  const ownTrace = spans.filter((span) => span.traceId === traceId.toLowerCase());
  const find = (name, service) => ownTrace.find((span) => span.name === name && (!service || span.service === service));
  const checkoutServer = ownTrace.find((span) => span.service === 'checkout' && span.kind === 2);
  const checkoutProcess = find('checkout.process', 'checkout');
  const checkoutDependency = find('checkout.reserve_inventory', 'checkout');
  const checkoutClient = ownTrace.find((span) => span.service === 'checkout' && span.kind === 3);
  const inventoryServer = ownTrace.find((span) => span.service === 'inventory' && span.kind === 2);
  const inventoryOperation = find('inventory.reserve', 'inventory');

  const required = [checkoutServer, checkoutProcess, checkoutDependency, checkoutClient, inventoryServer, inventoryOperation];
  if (required.some((span) => !span)) {
    const names = ownTrace.map((span) => `${span.service}:${span.name}:${span.kind}`).join(', ');
    throw new Error(`Trace ${traceId} is missing an expected service or operation span; received [${names}]`);
  }
  const links = [
    [checkoutProcess, checkoutServer],
    [checkoutDependency, checkoutProcess],
    [checkoutClient, checkoutDependency],
    [inventoryServer, checkoutClient],
    [inventoryOperation, inventoryServer],
  ];
  for (const [child, parent] of links) {
    if (child.parentSpanId !== parent.spanId) {
      throw new Error(`Span ${child.name} does not identify ${parent.name} as its parent`);
    }
  }
  if (expectFailure && String(checkoutServer.attributes['http.response.status_code']) !== '503') {
    throw new Error('Slow trace did not record the expected 503 response');
  }
  if (expectFailure && !checkoutClient.events?.some((event) => event.name === 'exception')) {
    throw new Error('Slow trace did not record the outbound timeout exception');
  }
  if (ownTrace.some((span) => Object.hasOwn(span.attributes, 'url.query'))) {
    throw new Error('Trace unexpectedly recorded a URL query attribute');
  }
  return ownTrace.length;
}

const [normalCount, slowCount] = await Promise.all([getTrace(normalTraceId, false), getTrace(slowTraceId, true)]);
console.log(`Jaeger trace verification passed: normal=${normalTraceId} (${normalCount} spans), slow=${slowTraceId} (${slowCount} spans)`);

const args = new Map(process.argv.slice(2).map((arg) => {
	const [key, value] = arg.replace(/^--/, '').split('=');
	return [key, value];
}));
const durationSeconds = Number(args.get('duration') ?? 5);
const concurrency = Number(args.get('concurrency') ?? 2);
const iterations = Number(args.get('iterations') ?? 5000);
const target = args.get('url') ?? 'http://127.0.0.1:8080/work';

if (!Number.isInteger(durationSeconds) || durationSeconds < 1 || durationSeconds > 10) throw new Error('--duration must be an integer from 1 to 10 seconds');
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('--concurrency must be an integer from 1 to 4');
if (!Number.isInteger(iterations) || iterations < 1 || iterations > 20000) throw new Error('--iterations must be an integer from 1 to 20000');
const url = new URL(target);
if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) throw new Error('--url must target localhost; this fixture must not generate external or production load');
url.pathname = '/work';
url.searchParams.set('iterations', String(iterations));

const latencies = [];
let errors = 0;
const deadline = Date.now() + durationSeconds * 1000;
const startedAt = Date.now();
async function worker() {
	while (Date.now() < deadline && latencies.length + errors < 50000) {
		const started = performance.now();
		try {
			const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			await response.arrayBuffer();
			latencies.push(performance.now() - started);
		} catch {
			errors += 1;
		}
	}
}
await Promise.all(Array.from({ length: concurrency }, worker));

function percentile(values, p) {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
}
const wallElapsedSeconds = (Date.now() - startedAt) / 1000;
const count = latencies.length + errors;
console.log(JSON.stringify({
	target: `${url.origin}${url.pathname}`,
	load_window_seconds: durationSeconds,
	wall_elapsed_seconds: Number(wallElapsedSeconds.toFixed(2)),
	concurrency,
	iterations_per_request: iterations,
	requests: count,
	throughput_requests_per_second: wallElapsedSeconds > 0 ? Number((latencies.length / wallElapsedSeconds).toFixed(2)) : 0,
	errors,
	latency_ms: Object.fromEntries([['p50', 0.5], ['p95', 0.95], ['p99', 0.99]].map(([name, p]) => [name, Number((percentile(latencies, p) ?? 0).toFixed(2))])),
}, null, 2));
if (errors > 0 || latencies.length === 0) process.exitCode = 1;

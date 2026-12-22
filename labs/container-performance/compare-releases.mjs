const args = new Map(process.argv.slice(2).map((arg) => {
	const [key, value] = arg.replace(/^--/, '').split('=');
	return [key, value];
}));
const baseline = args.get('baseline') ?? 'http://127.0.0.1:8080';
const candidate = args.get('candidate') ?? 'http://127.0.0.1:8081';
const runs = Number(args.get('runs') ?? 3);
const duration = Number(args.get('duration') ?? 5);
const concurrency = Number(args.get('concurrency') ?? 2);
const iterations = Number(args.get('iterations') ?? 5000);
const threshold = Number(args.get('threshold-percent') ?? 15);

function localHttpTarget(value, name) {
	const url = new URL(value);
	if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
		throw new Error(`--${name} must target localhost; this tool must not generate external or production load`);
	}
	return url.origin;
}

const baselineUrl = localHttpTarget(baseline, 'baseline');
const candidateUrl = localHttpTarget(candidate, 'candidate');
if (baselineUrl === candidateUrl) throw new Error('baseline and candidate must use different local ports');
if (!Number.isInteger(runs) || runs < 3 || runs > 5) throw new Error('--runs must be an integer from 3 to 5');
if (!Number.isInteger(duration) || duration < 2 || duration > 10) throw new Error('--duration must be an integer from 2 to 10 seconds');
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 4) throw new Error('--concurrency must be an integer from 1 to 4');
if (!Number.isInteger(iterations) || iterations < 1 || iterations > 20000) throw new Error('--iterations must be an integer from 1 to 20000');
if (!Number.isFinite(threshold) || threshold < 5 || threshold > 50) throw new Error('--threshold-percent must be from 5 to 50');

async function identifyRelease(url) {
	const target = new URL('/work', url);
	target.searchParams.set('iterations', String(iterations));
	const response = await fetch(target, { signal: AbortSignal.timeout(3000) });
	if (!response.ok) throw new Error(`release preflight failed for ${url}: HTTP ${response.status}`);
	const result = await response.json();
	if (typeof result.release !== 'string' || !Number.isFinite(result.work_factor)) {
		throw new Error(`release preflight for ${url} did not return the fixture release label and work factor`);
	}
	return { release: result.release, work_factor: result.work_factor };
}

const releases = {
	baseline: await identifyRelease(baselineUrl),
	candidate: await identifyRelease(candidateUrl),
};
if (releases.baseline.release === releases.candidate.release) {
	throw new Error('baseline and candidate must return distinct ATLAS_RELEASE labels');
}
if (releases.baseline.work_factor !== 1 || releases.candidate.work_factor !== 1.25) {
	throw new Error(`expected baseline work factor 1 and candidate work factor 1.25; received ${releases.baseline.work_factor} and ${releases.candidate.work_factor}`);
}

async function load(url, seconds) {
	const target = new URL('/work', url);
	target.searchParams.set('iterations', String(iterations));
	const latencies = [];
	let errors = 0;
	const startedAt = Date.now();
	const deadline = startedAt + seconds * 1000;
	async function worker() {
		while (Date.now() < deadline && latencies.length + errors < 50000) {
			const requestStarted = performance.now();
			try {
				const response = await fetch(target, { signal: AbortSignal.timeout(3000) });
				if (!response.ok) throw new Error(`HTTP ${response.status}`);
				await response.arrayBuffer();
				latencies.push(performance.now() - requestStarted);
			} catch {
				errors += 1;
			}
		}
	}
	await Promise.all(Array.from({ length: concurrency }, worker));
	if (errors > 0 || latencies.length === 0) {
		throw new Error(`load run for ${url} completed with ${errors} errors and ${latencies.length} successful requests`);
	}
	function percentile(values, fraction) {
		if (!values.length) return null;
		const sorted = [...values].sort((left, right) => left - right);
		return sorted[Math.min(sorted.length - 1, Math.ceil(fraction * sorted.length) - 1)];
	}
	const wallElapsedSeconds = (Date.now() - startedAt) / 1000;
	return {
		target: target.href,
		load_window_seconds: seconds,
		wall_elapsed_seconds: Number(wallElapsedSeconds.toFixed(2)),
		concurrency,
		iterations_per_request: iterations,
		requests: latencies.length + errors,
		throughput_requests_per_second: wallElapsedSeconds > 0 ? Number((latencies.length / wallElapsedSeconds).toFixed(2)) : 0,
		errors,
		latency_ms: Object.fromEntries([['p50', 0.5], ['p95', 0.95], ['p99', 0.99]].map(([name, fraction]) => [
			name,
			Number((percentile(latencies, fraction) ?? 0).toFixed(2)),
		])),
	};
}

const warmup = {
	baseline: await load(baselineUrl, 1),
	candidate: await load(candidateUrl, 1),
};
const samples = { baseline: [], candidate: [] };
for (let run = 0; run < runs; run += 1) {
	const order = run % 2 === 0 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
	for (const version of order) {
		samples[version].push(await load(version === 'baseline' ? baselineUrl : candidateUrl, duration));
	}
}

function median(values) {
	const sorted = [...values].sort((left, right) => left - right);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function summary(results, key) {
	const values = results.map((result) => key === 'p95' ? result.latency_ms.p95 : result.throughput_requests_per_second);
	return { median: Number(median(values).toFixed(2)), min: Number(Math.min(...values).toFixed(2)), max: Number(Math.max(...values).toFixed(2)) };
}

const baselineMetrics = { throughput: summary(samples.baseline, 'throughput'), p95: summary(samples.baseline, 'p95') };
const candidateMetrics = { throughput: summary(samples.candidate, 'throughput'), p95: summary(samples.candidate, 'p95') };
const p95ChangePercent = ((candidateMetrics.p95.median - baselineMetrics.p95.median) / baselineMetrics.p95.median) * 100;
const throughputDropPercent = ((baselineMetrics.throughput.median - candidateMetrics.throughput.median) / baselineMetrics.throughput.median) * 100;
const p95Signal = p95ChangePercent >= threshold && candidateMetrics.p95.median > baselineMetrics.p95.max;
const throughputSignal = throughputDropPercent >= threshold && candidateMetrics.throughput.median < baselineMetrics.throughput.min;
const stableNoSignal = Math.abs(p95ChangePercent) < threshold && Math.abs(throughputDropPercent) < threshold &&
	candidateMetrics.p95.median <= baselineMetrics.p95.max && candidateMetrics.throughput.median >= baselineMetrics.throughput.min;

console.log(JSON.stringify({
	releases,
	workload: { duration_seconds: duration, concurrency, iterations_per_request: iterations, runs_per_version: runs },
	threshold_percent: threshold,
	warmup,
	samples,
	comparison: {
		baseline: baselineMetrics,
		candidate: candidateMetrics,
		p95_change_percent: Number(p95ChangePercent.toFixed(2)),
		throughput_drop_percent: Number(throughputDropPercent.toFixed(2)),
		result: p95Signal || throughputSignal ? 'regression-signal' : stableNoSignal ? 'no-regression-signal' : 'inconclusive',
		decision_guidance: 'Treat this local result as a screening signal. Investigate noisy or inconclusive runs before accepting or rolling back a release.',
	},
}, null, 2));

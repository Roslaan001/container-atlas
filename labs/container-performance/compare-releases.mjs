import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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

const loadScript = fileURLToPath(new URL('./load.mjs', import.meta.url));
function load(url, seconds) {
	const result = spawnSync(process.execPath, [
		loadScript,
		`--duration=${seconds}`,
		`--concurrency=${concurrency}`,
		`--iterations=${iterations}`,
		`--url=${url}/work`,
	], { encoding: 'utf8', timeout: (seconds + 5) * 1000 });
	if (result.error) throw result.error;
	if (result.status !== 0) throw new Error(`load run failed for ${url}: ${result.stderr || result.stdout}`);
	return JSON.parse(result.stdout);
}

const warmup = {
	baseline: load(baselineUrl, 1),
	candidate: load(candidateUrl, 1),
};
const samples = { baseline: [], candidate: [] };
for (let run = 0; run < runs; run += 1) {
	const order = run % 2 === 0 ? ['baseline', 'candidate'] : ['candidate', 'baseline'];
	for (const version of order) {
		samples[version].push(load(version === 'baseline' ? baselineUrl : candidateUrl, duration));
	}
}

function median(values) {
	const sorted = [...values].sort((left, right) => left - right);
	const middle = Math.floor(sorted.length / 2);
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function summary(results, key) {
	const values = results.map((result) => key === 'p95' ? result.latency_ms.p95 : result[key]);
	return { median: Number(median(values).toFixed(2)), min: Number(Math.min(...values).toFixed(2)), max: Number(Math.max(...values).toFixed(2)) };
}

const baselineMetrics = { throughput: summary(samples.baseline, 'throughput_requests_per_second'), p95: summary(samples.baseline, 'p95') };
const candidateMetrics = { throughput: summary(samples.candidate, 'throughput_requests_per_second'), p95: summary(samples.candidate, 'p95') };
const p95ChangePercent = ((candidateMetrics.p95.median - baselineMetrics.p95.median) / baselineMetrics.p95.median) * 100;
const throughputDropPercent = ((baselineMetrics.throughput.median - candidateMetrics.throughput.median) / baselineMetrics.throughput.median) * 100;
const p95Signal = p95ChangePercent >= threshold && candidateMetrics.p95.median > baselineMetrics.p95.max;
const throughputSignal = throughputDropPercent >= threshold && candidateMetrics.throughput.median < baselineMetrics.throughput.min;
const stableNoSignal = Math.abs(p95ChangePercent) < threshold && Math.abs(throughputDropPercent) < threshold &&
	candidateMetrics.p95.median <= baselineMetrics.p95.max && candidateMetrics.throughput.median >= baselineMetrics.throughput.min;

console.log(JSON.stringify({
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

import { createHash } from 'node:crypto';

const options = new Map(process.argv.slice(2).map((arg) => {
	const [key, value] = arg.replace(/^--/, '').split('=');
	return [key, value];
}));
const mode = options.get('mode') ?? 'cpu';
const seconds = Number(options.get('seconds') ?? 3);
if (!['cpu', 'heap'].includes(mode)) throw new Error('--mode must be cpu or heap');
if (!Number.isInteger(seconds) || seconds < 1 || seconds > 5) throw new Error('--seconds must be an integer from 1 to 5');

if (mode === 'cpu') {
	const deadline = performance.now() + seconds * 1000;
	let checksum = 'atlas-profile-fixture';
	let operations = 0;
	while (performance.now() < deadline) {
		checksum = createHash('sha256').update(checksum).digest('hex');
		operations += 1;
	}
	console.log(JSON.stringify({ mode, seconds, operations, checksum }));
} else {
	const retained = [];
	for (let batch = 0; batch < 12; batch += 1) {
		for (let index = 0; index < 4000; index += 1) {
			retained.push({
				id: `${batch}-${index}`,
				label: `atlas-sample-${index % 200}`,
				payload: 'x'.repeat(128),
			});
		}
		await new Promise((resolve) => setTimeout(resolve, Math.ceil((seconds * 1000) / 12)));
	}
	console.log(JSON.stringify({
		mode,
		seconds,
		retained_objects: retained.length,
		heap_used_bytes: process.memoryUsage().heapUsed,
	}));
}

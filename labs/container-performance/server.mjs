import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '0.0.0.0';
const workFactor = Number(process.env.ATLAS_WORK_FACTOR ?? 1);
const release = process.env.ATLAS_RELEASE ?? 'unlabeled';
if (![1, 1.25].includes(workFactor)) throw new Error('ATLAS_WORK_FACTOR must be 1 or 1.25');
if (!/^[a-zA-Z0-9._-]{1,32}$/.test(release)) throw new Error('ATLAS_RELEASE must be a short alphanumeric label');
const server = createServer((request, response) => {
	const url = new URL(request.url ?? '/', 'http://localhost');
	if (url.pathname !== '/work') {
		response.writeHead(404).end('Use /work?iterations=5000\n');
		return;
	}

	const iterations = Number(url.searchParams.get('iterations') ?? 5000);
	if (!Number.isInteger(iterations) || iterations < 1 || iterations > 20000) {
		response.writeHead(400).end('iterations must be an integer from 1 to 20000\n');
		return;
	}

	const effectiveIterations = Math.ceil(iterations * workFactor);
	let value = 'container-atlas';
	for (let index = 0; index < effectiveIterations; index += 1) {
		value = createHash('sha256').update(value).digest('hex');
	}
	response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({
		release,
		iterations,
		work_factor: workFactor,
		effective_iterations: effectiveIterations,
		checksum: value,
	}));
});

server.listen(port, host, () => console.log(`performance fixture listening on ${host}:${port}`));

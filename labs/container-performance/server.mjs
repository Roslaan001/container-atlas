import { createServer } from 'node:http';
import { createHash } from 'node:crypto';

const port = Number(process.env.PORT ?? 8080);
const host = process.env.HOST ?? '0.0.0.0';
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

	let value = 'container-atlas';
	for (let index = 0; index < iterations; index += 1) {
		value = createHash('sha256').update(value).digest('hex');
	}
	response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ iterations, checksum: value }));
});

server.listen(port, host, () => console.log(`performance fixture listening on ${host}:${port}`));

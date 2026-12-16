const fs = require('node:fs');
const http = require('node:http');

const markerPath = '/tmp/startup-probe';
fs.writeFileSync(markerPath, 'writable\n');

const server = http.createServer((request, response) => {
	if (request.url !== '/healthz') {
		response.writeHead(404);
		response.end('not found');
		return;
	}

	response.writeHead(200, { 'content-type': 'application/json' });
	response.end(JSON.stringify({ status: 'ok', uid: process.getuid(), tmpWritable: fs.existsSync(markerPath) }));
});

server.listen(8080, '0.0.0.0', () => console.log('listening on :8080'));

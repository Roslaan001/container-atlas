const http = require('node:http');

const version = process.env.APP_VERSION ?? '1.0.0';
const server = http.createServer((request, response) => {
	if (request.url === '/health') {
		response.writeHead(200, { 'content-type': 'text/plain' });
		response.end('ok\n');
		return;
	}
	response.writeHead(200, { 'content-type': 'text/plain' });
	response.end(`Container Atlas sample ${version}\n`);
});

server.listen(8080, '0.0.0.0');

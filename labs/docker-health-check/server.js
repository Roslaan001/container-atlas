const { createServer } = require('node:http');

const port = Number(process.env.PORT ?? 8080);

const server = createServer((request, response) => {
	if (request.url === '/health') {
		response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
		response.end('ok\n');
		return;
	}

	response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
	response.end('not found\n');
});

server.listen(port, '0.0.0.0', () => {
	console.log(`listening on 0.0.0.0:${port}`);
});

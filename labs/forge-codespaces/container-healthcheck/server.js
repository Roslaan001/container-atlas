const http = require('node:http');

http.createServer((req, res) => {
	if (req.url === '/healthz') {
		res.writeHead(200, { 'content-type': 'text/plain' });
		res.end('ok\n');
		return;
	}
	res.writeHead(404, { 'content-type': 'text/plain' });
	res.end('not found\n');
}).listen(8080, '0.0.0.0', () => console.log('listening on :8080; health endpoint is /healthz'));

import { readFileSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';

function respond(request, response) {
	if (request.method !== 'GET') {
		response.writeHead(405, { allow: 'GET', 'content-type': 'text/plain; charset=utf-8' });
		response.end('Method not allowed\n');
		return;
	}
	if (request.url === '/healthz' || request.url === '/') {
		response.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' });
		response.end('container-atlas-connectivity-ok\n');
		return;
	}
	response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
	response.end('Not found\n');
}

const certPath = process.env.TLS_CERT_PATH || '/app/certs/server.crt';
const keyPath = process.env.TLS_KEY_PATH || '/app/certs/server.key';
const tlsOptions = { cert: readFileSync(certPath), key: readFileSync(keyPath) };
const bindAddress = process.env.BIND_ADDRESS || '0.0.0.0';
const httpPort = Number(process.env.HTTP_PORT || 8080);
const httpsPort = Number(process.env.HTTPS_PORT || 8443);

http.createServer(respond).listen(httpPort, bindAddress, () => process.stdout.write(`HTTP listening on ${bindAddress}:${httpPort}\n`));
https.createServer(tlsOptions, respond).listen(httpsPort, bindAddress, () => process.stdout.write(`HTTPS listening on ${bindAddress}:${httpsPort}\n`));

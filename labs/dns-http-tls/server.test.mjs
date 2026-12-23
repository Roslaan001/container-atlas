import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import test from 'node:test';

const root = new URL('.', import.meta.url).pathname;
const port = 19180 + (process.pid % 1000);
const tlsPort = port + 1;
const certDir = mkdtempSync(join(tmpdir(), 'atlas-dns-http-tls-'));
const certPath = join(certDir, 'server.crt');
const keyPath = join(certDir, 'server.key');

execFileSync('openssl', [
	'req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1',
	'-keyout', keyPath, '-out', certPath,
	'-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost',
], { stdio: 'ignore' });

let serverError = '';
const server = spawn(process.execPath, [join(root, 'server.mjs')], {
	stdio: ['ignore', 'ignore', 'pipe'],
	env: {
		...process.env,
		BIND_ADDRESS: '127.0.0.1',
		HTTP_PORT: String(port),
		HTTPS_PORT: String(tlsPort),
		TLS_CERT_PATH: certPath,
		TLS_KEY_PATH: keyPath,
	},
});
server.stderr.setEncoding('utf8');
server.stderr.on('data', (chunk) => { serverError += chunk; });

async function waitUntilReady() {
	for (let attempt = 0; attempt < 40; attempt++) {
		try {
			const response = await fetch(`http://127.0.0.1:${port}/healthz`);
			if (response.ok) return;
		} catch {}
		await new Promise((resolve) => setTimeout(resolve, 50));
	}
	throw new Error(`fixture did not become ready (exit ${server.exitCode ?? 'running'}): ${serverError}`);
}

function tlsRequest(hostname, ca) {
	return new Promise((resolve, reject) => {
		const request = https.get({ hostname, port: tlsPort, path: '/healthz', ca }, (response) => {
			let body = '';
			response.setEncoding('utf8');
			response.on('data', (chunk) => { body += chunk; });
			response.on('end', () => resolve({ status: response.statusCode, body }));
		});
		request.on('error', reject);
	});
}

test('local fixture distinguishes HTTP responses and TLS trust from hostname verification', async (t) => {
	t.after(() => {
		server.kill('SIGTERM');
		rmSync(certDir, { recursive: true, force: true });
	});
	await waitUntilReady();

	const healthy = await fetch(`http://127.0.0.1:${port}/healthz`);
	assert.equal(healthy.status, 200);
	assert.equal(await healthy.text(), 'container-atlas-connectivity-ok\n');

	const missing = await fetch(`http://127.0.0.1:${port}/not-present`);
	assert.equal(missing.status, 404);
	assert.equal(await missing.text(), 'Not found\n');

	await assert.rejects(tlsRequest('localhost'), /self-signed certificate/);
	assert.deepEqual(await tlsRequest('localhost', readFileSync(certPath)), {
		status: 200,
		body: 'container-atlas-connectivity-ok\n',
	});
	await assert.rejects(tlsRequest('127.0.0.1', readFileSync(certPath)), /does not match certificate|not in the cert's list/i);
});

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const region = process.env.SANDBOX_REGION ?? 'eu-west-1';
const names = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'SESSION_SECRET'];
for (const name of names) {
	if (!process.env[name]) throw new Error(`Set ${name} in the current shell before configuring the Lambda.`);
}
if (process.env.SESSION_SECRET.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');

const currentText = execFileSync('aws', ['lambda', 'get-function-configuration', '--function-name', 'atlas-sandbox-broker', '--region', region, '--query', 'Environment.Variables', '--output', 'json'], { encoding: 'utf8' });
const current = JSON.parse(currentText || '{}');
const variables = { ...current };
for (const name of names) variables[name] = process.env[name];
const dir = mkdtempSync(join(tmpdir(), 'atlas-broker-env-'));
const path = join(dir, 'environment.json');
try {
	writeFileSync(path, JSON.stringify({ Variables: variables }), { mode: 0o600 });
	execFileSync('aws', ['lambda', 'update-function-configuration', '--function-name', 'atlas-sandbox-broker', '--region', region, '--environment', `file://${path}`, '--query', 'LastUpdateStatus', '--output', 'text'], { stdio: 'ignore' });
	execFileSync('aws', ['lambda', 'wait', 'function-updated', '--function-name', 'atlas-sandbox-broker', '--region', region], { stdio: 'ignore' });
	console.log('Sandbox broker OAuth and session secrets updated in Lambda.');
} finally {
	rmSync(dir, { recursive: true, force: true });
}

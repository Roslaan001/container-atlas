import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const sourceRegion = process.env.SOURCE_REGION ?? 'eu-west-1';
const targetRegion = process.env.SANDBOX_REGION ?? 'eu-west-2';
const names = ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET', 'SESSION_SECRET'];
function aws(args) {
	return execFileSync('aws', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
}

const source = JSON.parse(aws(['lambda', 'get-function-configuration', '--function-name', 'atlas-sandbox-broker', '--region', sourceRegion, '--query', 'Environment.Variables', '--output', 'json']) || '{}');
for (const name of names) if (!source[name]) throw new Error(`The source Lambda is missing ${name}; configure it before copying.`);
const target = JSON.parse(aws(['lambda', 'get-function-configuration', '--function-name', 'atlas-sandbox-broker', '--region', targetRegion, '--query', 'Environment.Variables', '--output', 'json']) || '{}');
const variables = { ...target };
for (const name of names) variables[name] = source[name];

const dir = mkdtempSync(join(tmpdir(), 'atlas-broker-env-'));
const path = join(dir, 'environment.json');
try {
	writeFileSync(path, JSON.stringify({ Variables: variables }), { mode: 0o600 });
	aws(['lambda', 'update-function-configuration', '--function-name', 'atlas-sandbox-broker', '--region', targetRegion, '--environment', `file://${path}`, '--query', 'LastUpdateStatus', '--output', 'text']);
	aws(['lambda', 'wait', 'function-updated', '--function-name', 'atlas-sandbox-broker', '--region', targetRegion]);
	console.log(`Copied OAuth and session secrets to the broker in ${targetRegion}. Secret values were not printed.`);
} finally {
	rmSync(dir, { recursive: true, force: true });
}

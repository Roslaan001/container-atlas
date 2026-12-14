import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse, parseAllDocuments } from 'yaml';
import { realLabs } from '../src/forge/real-labs.ts';

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '../../../');
const readLab = (path: string) => readFileSync(resolve(repo, path), 'utf8');

test('every Forge challenge has a Codespaces real-lab path with setup, investigation, fix, verify, and cleanup', () => {
	for (const lab of Object.values(realLabs)) {
		assert.ok(lab.start.length > 0, `${lab.title} start commands`);
		assert.ok(lab.inspect.length > 0, `${lab.title} investigation commands`);
		assert.ok(lab.fix.length > 0, `${lab.title} remediation commands`);
		assert.ok(lab.verify.length > 0, `${lab.title} verification commands`);
		assert.ok(lab.reset.length > 0, `${lab.title} cleanup commands`);
	}
});

test('real labs clearly distinguish the local Docker health-check analogue from Amazon ECS', () => {
	assert.match(realLabs['ecs-health-check'].note ?? '', /does not create or connect to an Amazon ECS service/i);
	assert.match(realLabs['ecs-health-check'].platform, /Docker Compose/);
});

test('Kubernetes and resource exhaustion labs operate on real local tools', () => {
	assert.ok(realLabs['k8s-crashloop'].start.some(command => command.startsWith('minikube start')));
	assert.ok(realLabs['k8s-crashloop'].verify.some(command => command.startsWith('kubectl rollout status')));
	assert.ok(realLabs['resource-exhaustion'].start.some(command => command.startsWith('docker compose')));
	assert.ok(realLabs['resource-exhaustion'].inspect.some(command => command.startsWith('docker stats')));
});

test('real lab commands point to manifests and containers with the advertised failures', () => {
	const k8s = parseAllDocuments(readLab('labs/forge-codespaces/kubernetes-crashloop/incident.yaml'));
	assert.equal(k8s.length, 4);
	assert.equal(k8s[1]?.get('data')?.get('APP_MODE'), 'prodution');
	const health = parse(readLab('labs/forge-codespaces/container-healthcheck/compose.yaml')) as { services: { api: { healthcheck: { test: string[] } } } };
	assert.ok(health.services.api.healthcheck.test.some(command => command.includes(':8080/health')));
	assert.match(readLab('labs/forge-codespaces/container-healthcheck/server.js'), /req\.url === '\/healthz'/);
	const resources = parse(readLab('labs/forge-codespaces/resource-exhaustion/compose.yaml')) as { services: { worker: { mem_limit: string } } };
	assert.equal(resources.services.worker.mem_limit, '128m');
	assert.match(readLab('labs/forge-codespaces/resource-exhaustion/worker.js'), /targetMb/);
});

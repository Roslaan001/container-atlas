import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarios, freshRun, runCommand, updateVerification, evaluate } from '../src/forge/scenarios.ts';

test('each Forge scenario has a distinct failure and deterministic recovery output', () => {
	assert.equal(scenarios.length, 5);
	assert.ok(scenarios.every((scenario) => Number.isInteger(scenario.version) && scenario.version >= 1));
	assert.ok(scenarios.every((scenario) => scenario.competencies.length > 0 && scenario.competencies.every((item) => item.id.includes('.') && item.label.length > 0)));
	const k8s = scenarios[0]!;
	const k8sRun = freshRun();
	assert.match(runCommand(k8s, k8sRun, 'kubectl get pods'), /CrashLoopBackOff/);
	k8sRun.fixed = true;
	assert.match(runCommand(k8s, k8sRun, 'kubectl get pods'), /Running/);

	const ecs = scenarios[1]!;
	const ecsRun = freshRun();
	assert.match(runCommand(ecs, ecsRun, 'aws logs tail'), /GET \/health 404/);
	assert.match(runCommand(ecs, ecsRun, 'aws ecs describe-tasks'), /Task failed container health checks/);
	ecsRun.fixed = true;
	assert.match(runCommand(ecs, ecsRun, 'aws ecs describe-services'), /rolloutState=COMPLETED/);

	const resources = scenarios[2]!;
	const resourceRun = freshRun();
	assert.match(runCommand(resources, resourceRun, 'atlas metrics memory'), /limit reached/);
	resourceRun.fixed = true;
	assert.match(runCommand(resources, resourceRun, 'atlas metrics memory'), /no limit breach/);

	const storage = scenarios[3]!;
	const storageRun = freshRun();
	assert.equal(storage.id, 'k8s-storage');
	assert.match(runCommand(storage, storageRun, 'kubectl get pvc'), /Bound/);
	assert.match(runCommand(storage, storageRun, 'kubectl get pods'), /CrashLoopBackOff/);
	assert.match(runCommand(storage, storageRun, 'kubectl describe pod'), /\(ro\)/);
	assert.match(runCommand(storage, storageRun, 'kubectl logs'), /Read-only file system/);
	assert.match(runCommand(storage, storageRun, 'kubectl exec'), /unable to exec/);
	storageRun.fixed = true;
	assert.match(runCommand(storage, storageRun, 'kubectl get pods'), /Running/);
	assert.match(runCommand(storage, storageRun, 'kubectl describe pod'), /\(rw\)/);
	assert.match(runCommand(storage, storageRun, 'kubectl logs'), /write check passed/);
	assert.match(runCommand(storage, storageRun, 'kubectl exec'), /Restart the workload/);
	assert.equal(updateVerification(storage, storageRun, 'kubectl exec'), false);
	runCommand(storage, storageRun, 'kubectl rollout restart deployment/data-writer');
	assert.match(runCommand(storage, storageRun, 'kubectl exec'), /persistent-state-ok/);
	assert.equal(updateVerification(storage, storageRun, 'kubectl exec'), true);

	const security = scenarios[4]!;
	const securityRun = freshRun();
	assert.equal(security.id, 'container-security');
	assert.match(runCommand(security, securityRun, 'trivy image atlas-container-security:local'), /node:18-alpine3\.18/);
	assert.match(runCommand(security, securityRun, 'docker inspect atlas-container-security'), /uid 0/);
	assert.match(runCommand(security, securityRun, 'curl -fsS http://127.0.0.1:8088/healthz'), /"uid":0/);
	assert.equal(securityRun.securityScanVerified, false);
	assert.equal(securityRun.securityRuntimeVerified, false);
	assert.equal(securityRun.securityHealthVerified, false);
	securityRun.fixed = true;
	assert.match(runCommand(security, securityRun, 'trivy image atlas-container-security:local'), /none in this sample/);
	assert.match(runCommand(security, securityRun, 'docker inspect atlas-container-security'), /readOnlyRootfs=true/);
	assert.match(runCommand(security, securityRun, 'curl -fsS http://127.0.0.1:8088/healthz'), /"uid":1000/);
	assert.equal(securityRun.securityScanVerified, true);
	assert.equal(securityRun.securityRuntimeVerified, true);
	assert.equal(securityRun.securityHealthVerified, true);
});

test('simulated shell rejects host commands and unsupported commands clearly', () => {
	const scenario = scenarios[0]!;
	const run = freshRun();
	assert.match(runCommand(scenario, run, 'rm -rf /'), /Command not available/);
	assert.match(runCommand(scenario, run, 'help'), /kubectl get pods/);
	assert.equal(run.commands.length, 2);
});

test('assessment requires diagnosis, evidence, remediation, explanation, and verified recovery', () => {
	const scenario = scenarios[0]!;
	const run = freshRun();
	const poor = evaluate(scenario, run, { diagnosis: '', evidence: [], remediation: '', explanation: '' });
	assert.equal(poor.score, 0);
	run.fixed = true;
	run.verified = true;
	const good = evaluate(scenario, run, {
		diagnosis: scenario.diagnosisOptions[0]!,
		evidence: scenario.evidenceOptions.slice(0, 2),
		remediation: scenario.remediationOptions[0]!,
		explanation: 'The application rejects the misspelled mode at startup, exits, and enters a restart loop.',
	});
	assert.equal(good.score, 100);
	run.hints = 2;
	assert.equal(evaluate(scenario, run, {
		diagnosis: scenario.diagnosisOptions[0]!, evidence: scenario.evidenceOptions.slice(0, 2),
		remediation: scenario.remediationOptions[0]!, explanation: 'The invalid mode makes startup validation fail and the process exit.',
	}).score, 90);
});

test('container security recovery requires all three post-fix evidence checks', () => {
	const scenario = scenarios.find(item => item.id === 'container-security')!;
	const run = freshRun();
	const scan = 'CONTAINER_ENGINE=finch sh labs/forge-codespaces/container-security/scan-image.sh';
	const inspect = 'finch inspect atlas-container-security';
	const health = 'curl -fsS http://127.0.0.1:8088/healthz';

	for (const command of [scan, inspect, health]) {
		runCommand(scenario, run, command);
		assert.equal(updateVerification(scenario, run, command), false);
	}
	assert.equal(run.securityScanVerified, false, 'pre-fix scans must not count');
	assert.equal(run.securityRuntimeVerified, false, 'pre-fix inspection must not count');
	assert.equal(run.securityHealthVerified, false, 'pre-fix health checks must not count');

	run.fixed = true;
	runCommand(scenario, run, scan);
	assert.equal(updateVerification(scenario, run, scan), false, 'scan alone must not verify recovery');
	runCommand(scenario, run, inspect);
	assert.equal(updateVerification(scenario, run, inspect), false, 'scan and runtime inspection are not enough');
	runCommand(scenario, run, health);
	assert.equal(updateVerification(scenario, run, health), true, 'all three post-fix checks verify recovery');

	for (const key of ['securityScanVerified', 'securityRuntimeVerified', 'securityHealthVerified'] as const) {
		run[key] = false;
		assert.equal(updateVerification(scenario, run, health), false, `${key} is required`);
		run[key] = true;
	}
	assert.equal(updateVerification(scenario, run, health), true);
	assert.equal(evaluate(scenario, run, {
		diagnosis: scenario.diagnosisOptions[0]!,
		evidence: scenario.evidenceOptions.slice(0, 2),
		remediation: scenario.remediationOptions[0]!,
		explanation: 'The unsupported base and excessive runtime permissions increase image and container risk.',
	}).verification, true);
});

test('ECS incident assessment accepts a verified rollback as an alternative remediation', () => {
	const ecs = scenarios.find((scenario) => scenario.id === 'ecs-health-check')!;
	const run = freshRun();
	const rollback = ecs.acceptedRemediations![1]!;
	const result = evaluate(ecs, run, {
		diagnosis: ecs.diagnosisOptions[0]!,
		evidence: ecs.evidenceOptions.slice(0, 2),
		remediation: rollback,
		explanation: 'The application logs a 404 because the task definition probes a route the container does not serve.',
	});
	assert.equal(result.remediation, true);
	assert.match(runCommand(ecs, run, 'aws ecs describe-task-definition orders-api:41'), /previous service steady state/);
	run.appliedRemediation = rollback;
	run.fixed = true;
	assert.match(runCommand(ecs, run, 'aws ecs describe-services'), /taskDefinition=orders-api:41/);
	assert.match(runCommand(ecs, run, 'aws ecs describe-deployment'), /rollback to orders-api:41 verified/);
});

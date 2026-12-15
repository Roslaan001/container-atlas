import test from 'node:test';
import assert from 'node:assert/strict';
import { scenarios, freshRun, runCommand, evaluate } from '../src/forge/scenarios.ts';

test('each Forge scenario has a distinct failure and deterministic recovery output', () => {
	assert.equal(scenarios.length, 4);
	const k8s = scenarios[0]!;
	const k8sRun = freshRun();
	assert.match(runCommand(k8s, k8sRun, 'kubectl get pods'), /CrashLoopBackOff/);
	k8sRun.fixed = true;
	assert.match(runCommand(k8s, k8sRun, 'kubectl get pods'), /Running/);

	const ecs = scenarios[1]!;
	const ecsRun = freshRun();
	assert.match(runCommand(ecs, ecsRun, 'aws elbv2 describe-target-health'), /\[404\]/);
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
	assert.match(runCommand(storage, storageRun, 'kubectl exec'), /persistent-state-ok/);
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

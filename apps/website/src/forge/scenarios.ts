export type ScenarioId = 'k8s-crashloop' | 'ecs-health-check' | 'resource-exhaustion' | 'k8s-storage' | 'container-security';
export type Scenario = {
	id: ScenarioId;
	version: number;
	title: string;
	category: string;
	platform: string;
	level: string;
	minutes: number;
	description: string;
	competencies: { id: string; label: string }[];
	mission: string[];
	hint: string[];
	rootCause: string;
	fix: string;
	diagnosisOptions: string[];
	evidenceOptions: string[];
	remediationOptions: string[];
	acceptedRemediations?: string[];
	commands: string[];
};

export const scenarios: Scenario[] = [
	{
		id: 'k8s-crashloop', version: 1, title: 'The service that keeps restarting', category: 'Kubernetes', platform: 'Amazon EKS', level: 'Intermediate', minutes: 20,
		description: 'A production API is returning errors. Its pods enter CrashLoopBackOff shortly after each restart.',
		competencies: [{ id: 'eks.diagnose.crashloop', label: 'Pod lifecycle and CrashLoopBackOff' }, { id: 'kubernetes.workloads', label: 'Workload configuration' }, { id: 'observability.events.correlate', label: 'Correlate events and logs' }],
		mission: ['Find why the api pod exits after startup', 'Use evidence to support your diagnosis', 'Correct the workload and verify service recovery'],
		hint: ['Start with kubectl describe pod to inspect container state and injected environment.', 'The process exits before it can bind its port. Compare the required environment variable with the deployment configuration.'],
		rootCause: 'The deployment injects APP_MODE=prodution. The application rejects this invalid value and exits with code 1.',
		fix: 'Correct APP_MODE to production and roll out the deployment.',
		diagnosisOptions: ['Invalid application configuration (APP_MODE typo)', 'Container image cannot be pulled', 'Node is out of disk space', 'Service selector does not match the pods'],
		evidenceOptions: ['Container exits with code 1 after startup validation', 'APP_MODE is set to prodution in the pod environment', 'Image pull succeeds and the container starts', 'Pod is scheduled on a Ready node', 'Service selector targets the api pods'],
		remediationOptions: ['Correct APP_MODE to production and restart the rollout', 'Increase node disk capacity', 'Change the service selector to app=web', 'Use imagePullPolicy: Always'],
		commands: ['kubectl get pods', 'kubectl describe pod', 'kubectl logs', 'kubectl get events', 'kubectl get deployments', 'kubectl get services', 'kubectl get nodes'],
	},
	{
		id: 'ecs-health-check', version: 2, title: 'A deployment that never turns green', category: 'Amazon ECS', platform: 'Amazon ECS · Fargate', level: 'Advanced', minutes: 25,
		description: 'A release is stuck in deployment. New tasks start, then stop before the service can reach its healthy count.',
		competencies: [{ id: 'ecs.diagnose.health-checks', label: 'Diagnose ECS health checks' }, { id: 'foundations.health.checks', label: 'Container health checks' }, { id: 'ecs.deploy.rolling-circuit-breaker', label: 'ECS deployment recovery' }],
		mission: ['Inspect service deployment events and stopped tasks', 'Compare the task definition probe with the route served by the application', 'Update the check and confirm steady state'],
		hint: ['Compare the container health check in the task definition with the routes in the application logs.', 'The application listens on port 8080 and serves /healthz. The configured path is different.'],
		rootCause: 'The task definition health check probes /health on port 8080, but the application serves /healthz. Tasks are marked unhealthy and replaced.',
		fix: 'Set the container health check path to /healthz and deploy the new task definition.',
		diagnosisOptions: ['Health check probes the wrong path (/health instead of /healthz)', 'Tasks have insufficient CPU', 'Execution role cannot pull the image', 'Service has no subnets'],
		evidenceOptions: ['Container logs show 404 for the local probe GET /health', 'Container logs show the app listening on :8080', 'The stopped task was marked unhealthy by its container health check', 'Image pull completed successfully', 'Tasks entered RUNNING before being replaced'],
		remediationOptions: ['Change the health check path to /healthz and deploy', 'Roll back to the last known healthy task definition, then verify its health-check configuration', 'Double task CPU units', 'Attach a public IP to every task', 'Raise desired count from 2 to 4'],
		acceptedRemediations: ['Change the health check path to /healthz and deploy', 'Roll back to the last known healthy task definition, then verify its health-check configuration'],
		commands: ['aws ecs describe-services', 'aws ecs describe-tasks', 'aws logs tail', 'aws ecs describe-deployment', 'aws ecs describe-task-definition orders-api:42', 'aws ecs describe-task-definition orders-api:41'],
	},
	{
		id: 'resource-exhaustion', version: 1, title: 'The memory ceiling', category: 'Reliability engineering', platform: 'Containers · Kubernetes', level: 'Advanced', minutes: 30,
		description: 'An order processor fails intermittently during traffic spikes. Restarts cluster around the same time as queue growth.',
		competencies: [{ id: 'foundations.diagnose.oom', label: 'Diagnose OOM termination' }, { id: 'eks.resources.requests-limits', label: 'Configure resource requests and limits' }, { id: 'observability.metrics.container', label: 'Interpret container metrics' }],
		mission: ['Correlate memory, restarts, and application logs', 'Identify the resource limit causing the failure', 'Adjust resources and verify stability under replay'],
		hint: ['Compare working set with the configured memory limit at the time of each restart.', 'The working set reaches 512Mi. The container limit is also 512Mi, and the kernel kills it.'],
		rootCause: 'The container reaches its 512Mi memory limit during queue bursts and is OOMKilled. Its request and limit are undersized for observed working set.',
		fix: 'Raise the memory request to 768Mi and limit to 1Gi, then replay the burst.',
		diagnosisOptions: ['Memory limit is reached during queue bursts (OOMKilled)', 'CPU request is too high', 'Readiness probe causes restarts', 'Network packet loss exhausts file descriptors'],
		evidenceOptions: ['Working set peaks at 508–512Mi before each restart', 'Last termination reason is OOMKilled (137)', 'Configured memory limit is 512Mi', 'CPU remains below 60% during the incident', 'Queue depth rises before the restart window'],
		remediationOptions: ['Raise memory request to 768Mi and limit to 1Gi', 'Increase CPU limit to 4 cores', 'Disable the readiness probe', 'Double the replica count without changing memory'],
		commands: ['atlas metrics cpu', 'atlas metrics memory', 'kubectl describe pod', 'kubectl logs', 'kubectl get events', 'kubectl get deployments'],
	},
	{
		id: 'k8s-storage', version: 2, title: 'The volume that will not accept writes', category: 'Kubernetes storage', platform: 'Amazon EKS', level: 'Intermediate', minutes: 25,
		description: 'A stateful data writer keeps restarting. The persistent volume is bound and mounted, but every write fails.',
		competencies: [{ id: 'eks.storage.volumes', label: 'Kubernetes persistent volumes' }, { id: 'kubernetes.configuration.storage', label: 'Configure workload storage mounts' }],
		mission: ['Confirm the claim is bound and inspect the mounted volume configuration', 'Use pod logs and events to identify why writes fail', 'Correct the mount and verify data survives a pod restart'],
		hint: ['Check the PVC state, then compare the Deployment volumeMount with the write error in the previous container logs.', 'The claim is bound. The volumeMount is explicitly read-only, so the application receives a read-only filesystem error.'],
		rootCause: 'The PVC is bound, but the Deployment mounts it with readOnly: true. The writer exits when it cannot create its data file.',
		fix: 'Set the volumeMount readOnly field to false, roll out the Deployment, and verify the file remains after a pod restart.',
		diagnosisOptions: ['The persistent volume is mounted read-only, so the writer cannot create its data file', 'The PVC is still Pending because no StorageClass exists', 'The container image cannot be pulled', 'The node has exhausted its memory limit'],
		evidenceOptions: ['The PVC is Bound to a persistent volume', 'The previous container log reports a read-only file system on /data/probe', 'The Deployment volumeMount has readOnly: true', 'The Pod is waiting for a node to become Ready', 'The container image pull is failing'],
		remediationOptions: ['Set the volumeMount readOnly field to false, then verify data survives a pod restart', 'Create a second PVC with a larger capacity', 'Raise the container memory limit', 'Change the container image pull policy'],
		commands: ['kubectl get pvc', 'kubectl get pods', 'kubectl describe pod', 'kubectl logs', 'kubectl get events', 'kubectl rollout restart deployment/data-writer', 'kubectl exec'],
	},
	{
		id: 'container-security', version: 1, title: 'The image that should not ship', category: 'Container security', platform: 'Docker or Finch · OCI image', level: 'Intermediate', minutes: 30,
		description: 'A release candidate has known image findings and starts with broad default privileges. Review the image and runtime evidence before approving deployment.',
		competencies: [{ id: 'security.images.scan', label: 'Scan and review container images' }, { id: 'security.runtime.non-root', label: 'Run containers without root' }, { id: 'docker.security.optimize', label: 'Apply container runtime security controls' }],
		mission: ['Review the image scan and base image support status', 'Inspect the running identity and filesystem controls', 'Apply a safer image and runtime configuration, then rescan and verify the application'],
		hint: ['Read each finding with its package, installed version, fixed version, and severity. Also inspect the container UID and root filesystem setting.', 'The image uses an end-of-life Node 18 base and runs as root with a writable root filesystem and default capabilities.'],
		rootCause: 'The release candidate uses an end-of-life Node 18 Alpine base with known package findings and runs as root without a read-only root filesystem or dropped capabilities.',
		fix: 'Use a maintained Node LTS base, run as its non-root node user, make the root filesystem read-only, drop all unneeded capabilities, enable no-new-privileges, and provide only a bounded temporary filesystem for writes.',
		diagnosisOptions: ['The base image is end of life and the runtime keeps unnecessary root privileges and writable filesystem access', 'The image tag is mutable, which is the only issue', 'The application port is not published', 'The scanner database is stale, so all findings can be ignored'],
		evidenceOptions: ['The scanner reports findings in packages from the old base image', 'The running process has UID 0', 'The root filesystem is writable and the default capability set remains', 'The application health endpoint returns HTTP 200', 'The image contains no application dependency lockfile'],
		remediationOptions: ['Move to a maintained Node base and apply non-root, read-only filesystem, dropped capabilities, no-new-privileges, and bounded tmpfs controls', 'Suppress all scanner findings and keep the current base', 'Run the container in privileged mode to avoid permission errors', 'Disable scanning and rely only on the image tag'],
		commands: ['trivy image atlas-container-security:local', 'docker inspect atlas-container-security', 'curl -fsS http://127.0.0.1:8088/healthz', 'finch inspect atlas-container-security', 'docker compose ps'],
	},
];

export type Run = { fixed: boolean; verified: boolean; storageRestarted: boolean; securityScanVerified: boolean; securityRuntimeVerified: boolean; securityHealthVerified: boolean; commands: string[]; outputs: string[]; output: string; hints: number; completed: boolean; score?: number; appliedRemediation?: string };
export function freshRun(): Run { return { fixed: false, verified: false, storageRestarted: false, securityScanVerified: false, securityRuntimeVerified: false, securityHealthVerified: false, commands: [], outputs: [], output: '', hints: 0, completed: false }; }

export function runCommand(s: Scenario, run: Run, raw: string): string {
	const cmd = raw.trim().toLowerCase().replace(/\s+/g, ' ');
	if (!cmd) return 'Enter a command to inspect the simulated environment.';
	const fixed = run.fixed;
	const out = (value: string) => { run.commands.push(raw.trim()); return value; };
	if (s.id === 'container-security') {
		if (/^(trivy image|.*scan-image\.sh)/.test(cmd)) {
			if (fixed) run.securityScanVerified = true;
			return out(fixed
				? `SIMULATED SAMPLE SCAN\nTarget: atlas-container-security:local\nHIGH/CRITICAL findings: none in this sample database snapshot\nResults vary with the live vulnerability database; review any remaining findings.`
				: `SIMULATED SAMPLE SCAN\nTarget: atlas-container-security:local\nBase: node:18-alpine3.18\nHIGH and CRITICAL package findings detected\nReview package names, installed versions, fixed versions, and severity; the live scan result varies by database date.`);
		}
		if (/^(docker|finch) inspect/.test(cmd)) {
			if (fixed) run.securityRuntimeVerified = true;
			return out(fixed
				? `SIMULATED RUNTIME INSPECTION\nuser=node (uid 1000)\nreadOnlyRootfs=true\ncapDrop=[ALL]\nnoNewPrivileges=true\nWritable tmpfs: /tmp (16 MiB)`
				: `SIMULATED RUNTIME INSPECTION\nuser=root (uid 0)\nreadOnlyRootfs=false\ncapDrop=[]\nnoNewPrivileges=false`);
		}
		if (/^(docker|finch) compose ps/.test(cmd)) return out(`NAME                      SERVICE   STATUS\natlas-container-security   api       ${fixed ? 'Up (healthy)' : 'Up'}`);
		if (/^curl .*127\.0\.0\.1:8088\/healthz/.test(cmd)) {
			if (fixed) run.securityHealthVerified = true;
			return out(fixed ? `{"status":"ok","uid":1000,"tmpWritable":true}` : `{"status":"ok","uid":0,"tmpWritable":true}`);
		}
	}
	if (s.id === 'k8s-storage') {
		if (/^kubectl get pvc/.test(cmd)) return out(`NAME        STATUS   VOLUME                                     CAPACITY   ACCESS MODES   STORAGECLASS   AGE\natlas-data  Bound    pvc-2abbd4e1-9272-4f76-9b01-3cc43a739d54   1Gi        RWO            standard       18m`);
		if (/^kubectl get pods/.test(cmd)) return out(fixed ? `NAME                          READY   STATUS    RESTARTS   AGE\ndata-writer-7bd8d5f67c-m7q2p   1/1     Running   0          4m` : `NAME                          READY   STATUS             RESTARTS   AGE\ndata-writer-7bd8d5f67c-m7q2p   0/1     CrashLoopBackOff   5          2m`);
		if (/^kubectl describe pod/.test(cmd)) return out(`Name:             data-writer-7bd8d5f67c-m7q2p\nNamespace:        forge-storage-lab\nStatus:           ${fixed ? 'Running' : 'Running (container restarting)'}\nContainers:\n  data-writer:\n    State:          ${fixed ? 'Running' : 'Waiting: CrashLoopBackOff'}\n    Last State:     ${fixed ? 'Terminated: Completed' : 'Terminated: Error (exit code 2)'}\n    Restart Count:  ${fixed ? 0 : 5}\n    Mounts:\n      /data from atlas-data (${fixed ? 'rw' : 'ro'})\nVolumes:\n  atlas-data:\n    Type:           PersistentVolumeClaim (a reference to a PersistentVolumeClaim in the same namespace)\n    ClaimName:      atlas-data\nEvents:           ${fixed ? 'Started container data-writer; /data/probe write check passed' : 'Back-off restarting failed container data-writer'}`);
		if (/^kubectl logs/.test(cmd)) return out(fixed ? `write check passed: /data/probe\nexec sleep 3600` : `sh: can't create /data/probe: Read-only file system\nwriter exited with code 2`);
		if (/^kubectl get events/.test(cmd)) return out(fixed ? `LAST SEEN   TYPE     REASON    OBJECT                 MESSAGE\n2m         Normal   Started   pod/data-writer        Started container data-writer\n90s        Normal   Pulled    pod/data-writer        Container image already present` : `LAST SEEN   TYPE      REASON   OBJECT                 MESSAGE\n28s        Warning   BackOff  pod/data-writer        Back-off restarting failed container data-writer`);
		if (/^kubectl get deployments/.test(cmd)) return out(`NAME          READY   UP-TO-DATE   AVAILABLE\ndata-writer   ${fixed ? '1/1' : '0/1'}     1            ${fixed ? '1' : '0'}`);
		if (/^kubectl rollout restart deployment\/data-writer$/.test(cmd)) {
			if (!fixed) return out('The restarted writer still has a read-only volume mount.');
			run.storageRestarted = true;
			return out('deployment.apps/data-writer restarted; replacement pod is Ready in the simulation');
		}
		if (/^kubectl exec(?: |$)/.test(cmd)) {
			if (!fixed) return out('error: unable to exec into a container that is not running');
			return out(run.storageRestarted ? 'persistent-state-ok' : 'Write probe is present. Restart the workload and check that the data persists.');
		}
	}
	if (s.id === 'k8s-crashloop') {
		if (/^kubectl get pods/.test(cmd)) return out(fixed ? `NAME                  READY   STATUS    RESTARTS   AGE\napi-7d8f9c6b4-x2p4k   1/1     Running   0          4m` : `NAME                  READY   STATUS             RESTARTS   AGE\napi-7d8f9c6b4-x2p4k   0/1     CrashLoopBackOff   6          12m`);
		if (/^kubectl describe pod/.test(cmd)) return out(`Name:             api-7d8f9c6b4-x2p4k\nNamespace:        production\nNode:             ip-10-0-18-42/10.0.18.42\nStatus:           ${fixed ? 'Running' : 'Running (container restarting)'}\nContainers:\n  api:\n    Image:          123456789012.dkr.ecr.us-east-1.amazonaws.com/orders-api:v2.8.1\n    State:          ${fixed ? 'Running' : 'Waiting: CrashLoopBackOff'}\n    Last State:     ${fixed ? 'Terminated: Completed' : 'Terminated: Error (exit code 1)'}\n    Restart Count:  ${fixed ? 0 : 6}\n    Environment:\n      APP_MODE:     ${fixed ? 'production' : 'prodution'}\nEvents:           ${fixed ? 'Started container api; readiness probe succeeded' : 'Back-off restarting failed container api'}`);
		if (/^kubectl logs/.test(cmd)) return out(fixed ? `2026-12-13T10:42:02Z INFO  configuration validated mode=production\n2026-12-13T10:42:02Z INFO  listening addr=:8080\n2026-12-13T10:42:08Z INFO  readiness check passed` : `2026-12-13T10:34:11Z INFO  loading application configuration\n2026-12-13T10:34:11Z ERROR invalid APP_MODE "prodution": expected development, staging, production\n2026-12-13T10:34:11Z FATAL startup validation failed\nprocess exited with code 1`);
		if (/^kubectl get events/.test(cmd)) return out(fixed ? `LAST SEEN   TYPE     REASON      OBJECT                 MESSAGE\n2m         Normal   Started     pod/api-7d8f9c6b4-x2p4k   Started container api\n90s        Normal   Ready       pod/api-7d8f9c6b4-x2p4k   Readiness probe succeeded` : `LAST SEEN   TYPE      REASON     OBJECT                  MESSAGE\n34s        Warning   BackOff    pod/api-7d8f9c6b4-x2p4k   Back-off restarting failed container api\n3m         Normal    Pulled     pod/api-7d8f9c6b4-x2p4k   Successfully pulled image`);
		if (/^kubectl get deployments/.test(cmd)) return out(`NAME   READY   UP-TO-DATE   AVAILABLE   AGE\napi    ${fixed ? '3/3' : '0/3'}     3            ${fixed ? '3' : '0'}           18d`);
		if (/^kubectl get services/.test(cmd)) return out(`NAME         TYPE        CLUSTER-IP     PORT(S)    SELECTOR\norders-api   ClusterIP   10.100.32.14   8080/TCP   app=api`);
		if (/^kubectl get nodes/.test(cmd)) return out(`NAME           STATUS   ROLES    AGE   VERSION\nip-10-0-18-42  Ready    <none>   8d    v1.31.4\nip-10-0-22-17  Ready    <none>   8d    v1.31.4`);
	}
	if (s.id === 'ecs-health-check') {
		if (/^aws ecs describe-services/.test(cmd)) return out(fixed ? `SERVICE: orders-api  STATUS: ACTIVE  DESIRED: 2  RUNNING: 2  PENDING: 0\nDEPLOYMENT: PRIMARY  rolloutState=COMPLETED  taskDefinition=orders-api:${run.appliedRemediation?.startsWith('Roll back') ? '41' : '43'}` : `SERVICE: orders-api  STATUS: ACTIVE  DESIRED: 2  RUNNING: 1  PENDING: 0\nDEPLOYMENT: PRIMARY  rolloutState=IN_PROGRESS  taskDefinition=orders-api:42\nEVENT: (service orders-api) (task 9c21...) failed container health checks; stopping`);
		if (/^aws ecs describe-tasks/.test(cmd)) return out(fixed ? `TASK 3f81...  lastStatus=RUNNING  healthStatus=HEALTHY\ncontainer orders-api  exitCode=-  health=HEALTHY` : `TASK 9c21...  lastStatus=STOPPED  stoppedReason="Task failed container health checks"\ncontainer orders-api  exitCode=0  health=UNHEALTHY\nhealth check: curl -f http://localhost:8080/health`);
		if (/^aws logs tail/.test(cmd)) return out(`2026-12-13T10:16:04Z INFO  server listening on :8080\n2026-12-13T10:16:05Z INFO  GET /healthz 200 1ms\n2026-12-13T10:16:10Z INFO  ${fixed ? 'GET /healthz 200 1ms' : 'GET /health 404 1ms'} client=127.0.0.1`);
		if (/^aws ecs describe-deployment/.test(cmd)) return out(fixed ? `deploymentId=ecs-svc/9134  rolloutState=COMPLETED\n2/2 tasks healthy; ${run.appliedRemediation?.startsWith('Roll back') ? 'rollback to orders-api:41 verified' : 'circuit breaker reset'}` : `deploymentId=ecs-svc/9134  rolloutState=IN_PROGRESS\nfailedTasks=7  circuitBreaker=ENABLED  rollback=ARMED`);
		if (/^aws ecs describe-task-definition orders-api:41/.test(cmd)) return out(`TASK DEFINITION: orders-api:41  status=ACTIVE\nregistered before the current deployment; previous service steady state used this revision\ncontainer orders-api healthCheck=GET /healthz port=8080`);
		if (/^aws ecs describe-task-definition orders-api:42/.test(cmd)) return out('TASK DEFINITION: orders-api:42\ncontainer orders-api healthCheck=GET /health port=8080');

	}
	if (s.id === 'resource-exhaustion') {
		if (/^atlas metrics cpu/.test(cmd)) return out(`TIME       CPU USAGE   CPU LIMIT\n10:31      31%         1000m\n10:32      48%         1000m\n10:33      57%         1000m\n10:34      42%         1000m`);
		if (/^atlas metrics memory/.test(cmd)) return out(fixed ? `TIME       WORKING SET   REQUEST   LIMIT\n10:31      612Mi         768Mi     1Gi\n10:32      744Mi         768Mi     1Gi\n10:33      801Mi         768Mi     1Gi\n10:34      680Mi         768Mi     1Gi\nREPLAY: no limit breach` : `TIME       WORKING SET   REQUEST   LIMIT\n10:31      402Mi         256Mi     512Mi\n10:32      486Mi         256Mi     512Mi\n10:33      508Mi         256Mi     512Mi\n10:34      512Mi         256Mi     512Mi  ← limit reached\n10:34:12   container restart detected`);
		if (/^kubectl describe pod/.test(cmd)) return out(`Name: order-worker-6c7b9f8d9f-k4m2q\nNamespace: production\nContainers:\n  order-worker:\n    Requests:  cpu=250m  memory=${fixed ? '768Mi' : '256Mi'}\n    Limits:    cpu=1  memory=${fixed ? '1Gi' : '512Mi'}\n    Last State: ${fixed ? 'Running' : 'Terminated: OOMKilled (exit code 137)'}\n    Restart Count: ${fixed ? 0 : 12}`);
		if (/^kubectl logs/.test(cmd)) return out(`2026-12-13T10:34:09Z INFO  processing batch size=500 queue_depth=4821\n2026-12-13T10:34:11Z WARN  heap usage 96%\n${fixed ? '2026-12-13T10:34:13Z INFO  batch completed; memory returned to 680Mi' : '2026-12-13T10:34:12Z FATAL process killed by kernel (OOM)'}`);
		if (/^kubectl get events/.test(cmd)) return out(fixed ? `LAST SEEN   TYPE     REASON   OBJECT            MESSAGE\n2m         Normal   Started  pod/order-worker   Started container order-worker` : `LAST SEEN   TYPE      REASON     OBJECT            MESSAGE\n18s        Warning   OOMKilling pod/order-worker   Container order-worker exceeded memory limit\n18s        Normal    Killing    pod/order-worker   Stopping container order-worker`);
		if (/^kubectl get deployments/.test(cmd)) return out(`NAME           READY   UP-TO-DATE   AVAILABLE\norder-worker   ${fixed ? '3/3' : '2/3'}     3            ${fixed ? '3' : '2'}`);
	}
	if (cmd === 'help' || cmd === 'atlas help') return out(`Available commands for ${s.platform}:\n${s.commands.map(c => `  ${c}`).join('\n')}\nhelp  clear  hint`);
	return out(`Command not available in this simulated environment. Try "help" to see supported commands.\nNo host commands are executed.`);
}

export function updateVerification(s: Scenario, run: Run, raw: string): boolean {
	if (!run.fixed) return false;
	const cmd = raw.trim().toLowerCase().replace(/\s+/g, ' ');
	switch (s.id) {
		case 'container-security':
			run.verified = run.securityScanVerified && run.securityRuntimeVerified && run.securityHealthVerified;
			break;
		case 'k8s-storage':
			run.verified ||= run.storageRestarted && /^kubectl exec(?: |$)/.test(cmd);
			break;
		case 'resource-exhaustion':
			run.verified ||= /^atlas metrics memory(?: |$)/.test(cmd);
			break;
		case 'k8s-crashloop':
			run.verified ||= /^kubectl get (?:pods|deployments)(?: |$)/.test(cmd);
			break;
		case 'ecs-health-check':
			run.verified ||= /^aws ecs describe-(?:services|deployment)(?: |$)/.test(cmd);
			break;
	}
	return run.verified;
}

export type Submission = { diagnosis: string; evidence: string[]; remediation: string; explanation: string };
export function evaluate(s: Scenario, run: Run, submission: Submission) {
	const diagnosis = submission.diagnosis === s.diagnosisOptions[0];
	const evidence = submission.evidence.filter(x => s.evidenceOptions.slice(0, 3).includes(x)).length;
	const evidenceScore = Math.min(100, Math.round(evidence / 2 * 100));
	const remediation = (s.acceptedRemediations ?? [s.remediationOptions[0]!]).includes(submission.remediation);
	const explanation = submission.explanation.trim().length >= 35;
	const verification = run.verified;
	const raw = Math.round((diagnosis ? 25 : 0) + evidenceScore * 0.2 + (remediation ? 25 : 0) + (verification ? 20 : 0) + (explanation ? 10 : 0));
	const score = Math.max(0, raw - run.hints * 5);
	return { diagnosis, evidenceScore, remediation, explanation, verification, score, evidenceCount: evidence };
}

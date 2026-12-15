import type { ScenarioId } from './scenarios';

export type RealLab = {
	title: string;
	platform: string;
	description: string;
	note?: string;
	start: string[];
	inspect: string[];
	fix: string[];
	verify: string[];
	reset: string[];
};

/** Real commands for a learner-owned Codespace. These never run on the website or its host. */
export const realLabs: Record<ScenarioId, RealLab> = {
	'k8s-crashloop': {
		title: 'Kubernetes CrashLoopBackOff',
		platform: 'Minikube · Kubernetes',
		description: 'Start a real single-node Kubernetes cluster in your Codespace. The deployment exits because APP_MODE is misspelled in a ConfigMap.',
		start: [
			'minikube start --driver=docker --cpus=2 --memory=2048',
			'kubectl apply -f labs/forge-codespaces/kubernetes-crashloop/incident.yaml',
			'kubectl -n forge-k8s-lab rollout status deployment/api --timeout=90s || true',
		],
		inspect: [
			'kubectl get pods -n forge-k8s-lab',
			'kubectl describe pod -n forge-k8s-lab -l app=api',
			'kubectl logs -n forge-k8s-lab deployment/api --previous',
			'kubectl get events -n forge-k8s-lab --sort-by=.lastTimestamp',
		],
		fix: [
			`kubectl patch configmap api-config -n forge-k8s-lab --type merge -p '{"data":{"APP_MODE":"production"}}'`,
			'kubectl rollout restart deployment/api -n forge-k8s-lab',
		],
		verify: ['kubectl rollout status deployment/api -n forge-k8s-lab', 'kubectl get pods -n forge-k8s-lab', 'kubectl get endpoints -n forge-k8s-lab api'],
		reset: ['kubectl delete namespace forge-k8s-lab --ignore-not-found'],
	},
	'ecs-health-check': {
		title: 'Container health check failure',
		platform: 'Docker Compose · ECS health-check concepts',
		description: 'Run a real container whose health check probes the wrong endpoint. Inspect its health status and logs, fix the path, and recreate the container.',
		note: 'This is a real local Docker health check that teaches the same failure pattern. It does not create or connect to an Amazon ECS service. The hosted AWS sandbox is currently unavailable.',
		start: ['docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml up --build -d'],
		inspect: [
			'docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml ps',
			'docker inspect --format "{{json .State.Health}}" forge-healthcheck-api',
			'docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml logs api',
		],
		fix: [
			"sed -i 's|:8080/health|:8080/healthz|' labs/forge-codespaces/container-healthcheck/compose.yaml",
			'docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml up -d --force-recreate',
		],
		verify: ['docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml ps', 'docker inspect --format "{{.State.Health.Status}}" forge-healthcheck-api'],
		reset: ['docker compose -f labs/forge-codespaces/container-healthcheck/compose.yaml down --remove-orphans'],
	},
	'resource-exhaustion': {
		title: 'Container memory exhaustion',
		platform: 'Docker · real memory limit',
		description: 'Run a real worker container with a 128 MiB memory limit. Watch Docker restart it during a bounded memory burst, then raise the limit and verify it stays healthy.',
		start: ['docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml up --build -d'],
		inspect: [
			'docker stats --no-stream forge-memory-worker',
			'docker inspect --format "restarts={{.RestartCount}} state={{.State.Status}} exit={{.State.ExitCode}} oom={{.State.OOMKilled}}" forge-memory-worker',
			'docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml logs --tail=30 worker',
		],
		fix: [
			'sed -i "s/mem_limit: 128m/mem_limit: 768m/" labs/forge-codespaces/resource-exhaustion/compose.yaml',
			'docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml up -d --force-recreate',
		],
		verify: ['docker stats --no-stream forge-memory-worker', 'docker inspect --format "restarts={{.RestartCount}} state={{.State.Status}} oom={{.State.OOMKilled}}" forge-memory-worker'],
		reset: ['docker compose -f labs/forge-codespaces/resource-exhaustion/compose.yaml down --remove-orphans'],
	},
	'k8s-storage': {
		title: 'Kubernetes persistent storage troubleshooting',
		platform: 'Minikube · Kubernetes',
		description: 'Diagnose a PVC stuck Pending because its StorageClass does not exist, then trace a writer crash to a read-only volume mount and verify persistent data recovery.',
		note: 'Runs in your Codespace Minikube cluster. The StorageClass is local and no AWS resources are created.',
		start: [
			'minikube start --driver=docker --cpus=2 --memory=2048',
			'kubectl apply -f labs/forge-codespaces/storage-troubleshooting/incident.yaml',
		],
		inspect: [
			'kubectl get pvc -n forge-storage-lab',
			'kubectl describe pvc atlas-data -n forge-storage-lab',
			'kubectl get storageclass',
			'kubectl get events -n forge-storage-lab --sort-by=.lastTimestamp',
		],
		fix: [
			'kubectl scale deployment/data-writer -n forge-storage-lab --replicas=0',
			'kubectl wait --for=delete pod -l app=data-writer -n forge-storage-lab --timeout=120s',
			'kubectl delete pvc atlas-data -n forge-storage-lab',
			'kubectl apply -f labs/forge-codespaces/storage-troubleshooting/claim-recovered.yaml',
			"kubectl wait --for=jsonpath='{.status.phase}'=Bound pvc/atlas-data -n forge-storage-lab --timeout=120s",
			'kubectl scale deployment/data-writer -n forge-storage-lab --replicas=1',
			"kubectl wait --for=jsonpath='{.status.phase}'=Running pod -l app=data-writer -n forge-storage-lab --timeout=120s",
			'kubectl describe pod -n forge-storage-lab -l app=data-writer',
			'kubectl logs -n forge-storage-lab -l app=data-writer --tail=20',
			`kubectl patch deployment data-writer -n forge-storage-lab --type=json -p='[{"op":"replace","path":"/spec/template/spec/containers/0/volumeMounts/0/readOnly","value":false}]'`,
			'kubectl rollout status deployment/data-writer -n forge-storage-lab --timeout=120s',
		],
		verify: [
			'kubectl get pvc,pods -n forge-storage-lab',
			'kubectl exec -n forge-storage-lab deployment/data-writer -- cat /data/probe',
			'kubectl rollout restart deployment/data-writer -n forge-storage-lab',
			'kubectl rollout status deployment/data-writer -n forge-storage-lab --timeout=120s',
			'kubectl exec -n forge-storage-lab deployment/data-writer -- cat /data/probe',
		],
		reset: ['kubectl delete namespace forge-storage-lab --ignore-not-found'],
	},
};

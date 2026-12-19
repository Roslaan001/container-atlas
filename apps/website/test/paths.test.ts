import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { classifyCompetency, type CompetencyPage } from '../src/competency-coverage.ts';
import { competencies, pages, published } from './helpers.ts';

const allDocs = pages();
const publishedDocs = allDocs.filter(published);
const allComps = competencies();
const eksComps = allComps.filter((c) => c.domain === 'eks');

// Build mapping from competency ID to list of covering published pages
const pagesByCompetency = new Map<string, CompetencyPage[]>();
for (const doc of publishedDocs) {
	const compRefs = doc.fm.atlas?.competencies ?? [];
	for (const ref of compRefs) {
		const refId = typeof ref === 'string' ? ref : ref.id;
		const list = pagesByCompetency.get(refId) ?? [];
		list.push({
			title: doc.fm.title ?? doc.file,
			href: doc.url,
			type: doc.fm.atlas?.type ?? 'unknown',
				status: doc.fm.atlas?.status,
			order: doc.fm.sidebar?.order ?? 999,
		});
		pagesByCompetency.set(refId, list);
	}
}

describe('classifyCompetency logic', () => {
	test('empty pages array returns planned status', () => {
		const res = classifyCompetency([]);
		assert.equal(res.type, 'planned');
		assert.equal(res.badge, 'Planned');
		assert.equal(res.isPlanned, true);
		assert.equal(res.isLessonBacked, false);
		assert.equal(res.primaryPage, undefined);
	});

	test('undefined pages returns planned status', () => {
		const res = classifyCompetency(undefined as unknown as CompetencyPage[]);
		assert.equal(res.type, 'planned');
		assert.equal(res.badge, 'Planned');
		assert.equal(res.isPlanned, true);
	});

	test('competency with a lesson is classified as lesson and not planned', () => {
		const res = classifyCompetency([
			{ title: 'Kubernetes Workloads', href: '/eks/workloads/', type: 'lesson' },
		]);
		assert.equal(res.type, 'lesson');
		assert.equal(res.badge, 'Lesson');
		assert.equal(res.isLessonBacked, true);
		assert.equal(res.isPlanned, false);
		assert.equal(res.primaryPage?.href, '/eks/workloads/');
	});

	test('draft-only coverage is labelled as draft rather than a finished lesson', () => {
		const res = classifyCompetency([
			{ title: 'Draft lesson', href: '/draft/', type: 'lesson', status: 'draft' },
		]);
		assert.equal(res.type, 'draft');
		assert.equal(res.badge, 'Draft content');
		assert.equal(res.primaryPage?.href, '/draft/');
		assert.equal(res.isLessonBacked, false);
	});

	test('a reviewed lesson remains primary when draft pages cover the same competency', () => {
		const res = classifyCompetency([
			{ title: 'Draft lesson', href: '/draft/', type: 'lesson', status: 'draft' },
			{ title: 'Reviewed practice', href: '/practice/', type: 'practice', status: 'reviewed' },
		]);
		assert.equal(res.type, 'practice');
		assert.equal(res.primaryPage?.href, '/practice/');
		assert.equal(res.allPages.length, 2);
	});

	test('competency with both a lesson and an incident prefers lesson', () => {
		const res = classifyCompetency([
			{ title: 'CrashLoopBackOff Incident', href: '/incidents/crashloop/', type: 'incident' },
			{ title: 'Kubernetes Workloads', href: '/eks/workloads/', type: 'lesson' },
		]);
		assert.equal(res.type, 'lesson');
		assert.equal(res.badge, 'Lesson');
		assert.equal(res.isLessonBacked, true);
		assert.equal(res.isIncidentOnly, false);
		assert.equal(res.primaryPage?.type, 'lesson');
	});

	test('competency with a lab is classified as lab', () => {
		const res = classifyCompetency([
			{ title: 'EKS Auto Mode Lab', href: '/eks/auto-mode-first-deployment/', type: 'lab' },
		]);
		assert.equal(res.type, 'lab');
		assert.equal(res.badge, 'Lab');
		assert.equal(res.isLabBacked, true);
		assert.equal(res.isLessonBacked, false);
	});

	test('competency with only an incident is classified as incident-based (partial coverage)', () => {
		const res = classifyCompetency([
			{ title: 'Auto Mode No Nodes Incident', href: '/incidents/auto-mode-no-nodes/', type: 'incident' },
		]);
		assert.equal(res.type, 'incident');
		assert.equal(res.badge, 'Incident-based');
		assert.equal(res.isIncidentOnly, true);
		assert.equal(res.isLessonBacked, false);
		assert.equal(res.isPlanned, false);
	});

	test('competency with a practice is classified as practice', () => {
		const res = classifyCompetency([
			{ title: 'Handle SIGTERM', href: '/practices/handle-sigterm/', type: 'practice' },
		]);
		assert.equal(res.type, 'practice');
		assert.equal(res.badge, 'Practice');
		assert.equal(res.isLessonBacked, false);
		assert.equal(res.isPlanned, false);
	});
});

describe('EKS competencies coverage integrity', () => {
	test('all 16 EKS competencies are registered in competency catalog', () => {
		assert.equal(eksComps.length, 16, `Expected 16 EKS competencies, found ${eksComps.length}`);
	});

	test('all 16 EKS competencies have published content (none are planned)', () => {
		for (const comp of eksComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`EKS competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('all published EKS lessons are correctly classified as lesson-backed', () => {
		const expectedLessons = [
			'eks.concepts.workloads',
			'eks.networking.pod-ips',
			'eks.ingress.load-balancing',
			'eks.iam.pod-identity',
			'eks.storage.volumes',
			'eks.autoscaling.pods',
			'eks.auto-mode.nodepools',
			'eks.scheduling.node-architecture',
			'eks.operations.upgrades',
		];

		for (const compId of expectedLessons) {
			const pages = pagesByCompetency.get(compId) ?? [];
			const status = classifyCompetency(pages);
			assert.equal(
				status.type,
				'lesson',
				`Expected ${compId} to have type 'lesson', got '${status.type}'`,
			);
			assert.equal(
				status.badge,
				'Lesson',
				`Expected ${compId} to have badge 'Lesson', got '${status.badge}'`,
			);
			assert.equal(
				status.isLessonBacked,
				true,
				`Expected ${compId} to be lesson-backed`,
			);
			assert.equal(
				status.isPlanned,
				false,
				`Expected ${compId} to not be planned`,
			);
		}
	});

	test('eks.deploy.auto-first retains verified lab backing without counting its draft lesson', () => {
		const pages = pagesByCompetency.get('eks.deploy.auto-first') ?? [];
		const status = classifyCompetency(pages);
		assert.equal(status.isLabBacked, true);
		assert.equal(status.isLessonBacked, false);
		assert.ok(pages.some((page) => page.href === '/eks/auto-mode-first-deployment/' && page.type === 'lab'));
		assert.ok(pages.some((page) => page.href === '/eks/first-deployment-and-sizing/' && page.status === 'draft'));
	});

	test('eks.auto-mode.nodepools is backed by both a dedicated lesson and diagnostic incident', () => {
		const pages = pagesByCompetency.get('eks.auto-mode.nodepools') ?? [];
		const types = new Set(pages.map((p) => p.type));
		assert.ok(types.has('lesson'), 'eks.auto-mode.nodepools must have a published lesson');
		assert.ok(types.has('incident'), 'eks.auto-mode.nodepools must have a published incident');
		const status = classifyCompetency(pages);
		assert.equal(status.type, 'lesson');
		assert.equal(status.isLessonBacked, true);
		assert.equal(status.primaryPage?.href, '/eks/auto-mode-nodepools/');
	});

	test('no published lesson across any domain is marked planned', () => {
		const allLessonPages = publishedDocs.filter((p) => p.fm.atlas?.type === 'lesson');
		for (const page of allLessonPages) {
			const compRefs = page.fm.atlas?.competencies ?? [];
			for (const ref of compRefs) {
				const refId = typeof ref === 'string' ? ref : ref.id;
				const pages = pagesByCompetency.get(refId) ?? [];
				const status = classifyCompetency(pages);
				assert.notEqual(
					status.type,
					'planned',
					`Lesson ${page.file} references competency ${refId} which was classified as planned`,
				);
			}
		}
	});
});

describe('EKS upgrade pricing calculation integrity', () => {
	const upgradeDoc = publishedDocs.find((p) => p.url === '/eks/cluster-upgrades/');

	test('cluster-upgrades lesson exists in published documentation', () => {
		assert.ok(upgradeDoc, 'cluster-upgrades lesson must exist');
	});

	test('cluster-upgrades lesson never contains mathematical error "600%"', () => {
		assert.doesNotMatch(
			upgradeDoc!.body,
			/600%/i,
			'Mathematical error "600%" found in cluster-upgrades.md',
		);
	});

	test('cluster-upgrades lesson states fee increases sixfold (500% increase over original price)', () => {
		assert.match(
			upgradeDoc!.body,
			/increases sixfold/i,
			'Expected "increases sixfold" in cluster-upgrades.md',
		);
		assert.match(
			upgradeDoc!.body,
			/500% increase/i,
			'Expected "500% increase" in cluster-upgrades.md',
		);
		assert.match(
			upgradeDoc!.body,
			/0\.10.*0\.60/i,
			'Expected price transition from $0.10 to $0.60/hour',
		);
	});

	test('monthly cost figures are mathematically consistent', () => {
		// $0.10/hr * 730 hr/mo approx $72-$73
		// $0.60/hr * 730 hr/mo approx $432-$438
		// Surcharge is $0.50/hr * 730 hr/mo approx $360-$365
		assert.match(upgradeDoc!.body, /432/);
		assert.match(upgradeDoc!.body, /360/);
	});

	test('cluster-upgrades title matches required specification', () => {
		assert.equal(
			upgradeDoc!.fm.title,
			'Upgrading an Amazon EKS Cluster: Control Plane, Add-ons and Nodes',
			'cluster-upgrades title must match the exact specification',
		);
	});

	test('cluster-upgrades distinguishes control plane availability from workload downtime', () => {
		// Frontmatter description must not promise zero downtime
		assert.doesNotMatch(
			upgradeDoc!.fm.description ?? '',
			/zero downtime/i,
			'Frontmatter description must not promise zero downtime',
		);
		// Must clearly explain control plane vs workload availability
		assert.match(
			upgradeDoc!.body,
			/Control Plane Availability vs\. Workload Availability/i,
			'Must distinguish control plane availability from workload availability',
		);
		assert.match(
			upgradeDoc!.body,
			/AWS does NOT guarantee zero workload downtime/i,
			'Must explicitly state that AWS does not guarantee zero workload downtime',
		);
		// Must document key operational factors
		assert.match(upgradeDoc!.body, /PodDisruptionBudgets/);
		assert.match(upgradeDoc!.body, /Readiness and Liveness Probes/i);
		assert.match(upgradeDoc!.body, /Multiple Replicas/i);
		assert.match(upgradeDoc!.body, /Cluster Scheduling Capacity/i);
	});
});

describe('EKS load balancing and Gateway API accuracy', () => {
	const lbDoc = publishedDocs.find((p) => p.url === '/eks/load-balancing/');

	test('load-balancing lesson exists in published documentation', () => {
		assert.ok(lbDoc, 'load-balancing lesson must exist');
	});

	test('uses correct GatewayClass controller names and avoids invalid eks.amazonaws.com/alb for GatewayClass', () => {
		// Correct controller names
		assert.match(
			lbDoc!.body,
			/eks\.amazonaws\.com\/gateway-alb/,
			'Must reference eks.amazonaws.com/gateway-alb',
		);
		assert.match(
			lbDoc!.body,
			/eks\.amazonaws\.com\/gateway-nlb/,
			'Must reference eks.amazonaws.com/gateway-nlb',
		);

		// Must not use eks.amazonaws.com/alb as a GatewayClass controllerName
		assert.doesNotMatch(
			lbDoc!.body,
			/controllerName:\s*eks\.amazonaws\.com\/alb\b/,
			'Must never use eks.amazonaws.com/alb as controllerName in GatewayClass',
		);
		assert.doesNotMatch(
			lbDoc!.body,
			/GatewayClass:\s*eks\.amazonaws\.com\/alb\b/,
			'Must never declare GatewayClass: eks.amazonaws.com/alb',
		);
	});

	test('explains Gateway API CRD management and verification', () => {
		assert.match(
			lbDoc!.body,
			/gatewayApi\.crds\.managed/,
			'Must explain gatewayApi.crds.managed configuration',
		);
		assert.match(
			lbDoc!.body,
			/does not(?:\s|\*)+automatically install or manage Gateway API CRDs/i,
			'Must clarify that enabling load balancing does not automatically install Gateway API CRDs',
		);
		assert.match(
			lbDoc!.body,
			/kubectl get crd \| grep gateway\.networking\.k8s\.io/,
			'Must instruct pre-flight verification of Gateway API CRDs',
		);
	});

	test('accurately documents supported route types and TLSRoute limitation in Auto Mode', () => {
		// Supported route types in EKS Auto Mode
		assert.match(lbDoc!.body, /HTTPRoute/);
		assert.match(lbDoc!.body, /GRPCRoute/);
		assert.match(lbDoc!.body, /TCPRoute/);
		assert.match(lbDoc!.body, /UDPRoute/);

		// Must clearly state that TLSRoute is NOT supported in Auto Mode
		assert.match(
			lbDoc!.body,
			/TLSRoute.*is NOT supported in EKS Auto Mode|TLSRoute.*is unsupported in Auto Mode/i,
			'Must explicitly state that TLSRoute is not supported in Auto Mode',
		);
	});

	test('accurately scopes TLS passthrough and provides actionable NLB TCPRoute pattern', () => {
		assert.match(
			lbDoc!.body,
			/Does NOT support TLS Passthrough/i,
			'Must state that Application Load Balancer does not support TLS Passthrough',
		);
		assert.match(
			lbDoc!.body,
			/TCPRoute/,
			'Must demonstrate TCPRoute for Layer 4 stream passthrough',
		);
		assert.match(
			lbDoc!.body,
			/passthrough-nlb-gateway/,
			'Must demonstrate NLB Gateway for TLS stream forwarding',
		);
	});

	test('documents AWS extension CRDs and cross-references official documentation', () => {
		assert.match(lbDoc!.body, /TargetGroupConfiguration/);
		assert.match(lbDoc!.body, /LoadBalancerConfiguration/);
		assert.match(lbDoc!.body, /ListenerRuleConfiguration/);
		assert.match(lbDoc!.body, /gateway\.k8s\.aws\/v1/);
		assert.match(lbDoc!.body, /auto-configure-gateway-api\.html/);
	});
});

describe('EKS persistent storage and multi-AZ constraints', () => {
	const ebsDoc = publishedDocs.find((p) => p.url === '/eks/storage-ebs/');
	const statefulDoc = publishedDocs.find((p) => p.url === '/eks/stateful-workloads/');

	test('storage-ebs documents patterns to overcome single-AZ EBS limitations', () => {
		assert.ok(ebsDoc, 'storage-ebs lesson must exist');
		assert.match(
			ebsDoc!.body,
			/Overcoming the Single-AZ Constraint in Production/i,
			'Must contain section on overcoming single-AZ constraint',
		);
		assert.match(
			ebsDoc!.body,
			/WaitForFirstConsumer/,
			'Must explain WaitForFirstConsumer binding',
		);
		assert.match(
			ebsDoc!.body,
			/VolumeSnapshot/,
			'Must document VolumeSnapshot disaster recovery pattern',
		);
		assert.match(
			ebsDoc!.body,
			/nodeAffinity/,
			'Must document nodeAffinity zone pinning',
		);
	});

	test('stateful-workloads documents multi-AZ zone spread and volume binding dynamics', () => {
		assert.ok(statefulDoc, 'stateful-workloads lesson must exist');
		assert.match(
			statefulDoc!.body,
			/topologySpreadConstraints/,
			'Must demonstrate topologySpreadConstraints across zones',
		);
		assert.match(
			statefulDoc!.body,
			/topology\.kubernetes\.io\/zone/,
			'Must use zone topology key for spreading stateful pods',
		);
		assert.match(
			statefulDoc!.body,
			/efs\.csi\.aws\.com/,
			'Must document Amazon EFS CSI driver for multi-AZ shared persistence',
		);
	});
});

describe('ECS curriculum technical depth and operational accuracy', () => {
	const archDoc = publishedDocs.find((p) => p.url === '/ecs/architecture/');
	const netDoc = publishedDocs.find((p) => p.url === '/ecs/networking/');
	const secDoc = publishedDocs.find((p) => p.url === '/ecs/security-iam/');
	const deployDoc = publishedDocs.find((p) => p.url === '/ecs/deployments/');
	const capDoc = publishedDocs.find((p) => p.url === '/ecs/capacity-providers/');
	const incidentDoc = publishedDocs.find((p) => p.url === '/incidents/ecs-circuit-breaker-rollback/');

	test('architecture documents control plane internals, scheduler loop, and compute trade-offs', () => {
		assert.ok(archDoc, 'ecs/architecture lesson must exist');
		assert.match(archDoc!.body, /State Engine/, 'Must explain ECS State Engine');
		assert.match(archDoc!.body, /Service Scheduler/, 'Must document Service Scheduler reconciliation loop');
		assert.match(archDoc!.body, /ECS Anywhere/, 'Must document ECS Anywhere');
		assert.match(archDoc!.body, /AWS Fargate/, 'Must compare Fargate vs EC2 compute models');
	});

	test('networking documents awsvpc ENI mechanics, bridge dynamic ports, and Cloud Map', () => {
		assert.ok(netDoc, 'ecs/networking lesson must exist');
		assert.match(netDoc!.body, /networkMode.*awsvpc/i, 'Must document awsvpc mode');
		assert.match(netDoc!.body, /ENI Trunking/, 'Must explain ENI trunking on EC2');
		assert.match(netDoc!.body, /AWS Cloud Map/, 'Must document Cloud Map service discovery');
		assert.match(netDoc!.body, /deregistration_delay/, 'Must document connection draining');
	});

	test('security-iam documents 3-role separation and link-local credentials endpoint', () => {
		assert.ok(secDoc, 'ecs/security-iam lesson must exist');
		assert.match(secDoc!.body, /Task Execution Role/, 'Must explain Task Execution Role');
		assert.match(secDoc!.body, /Task IAM Role/, 'Must explain Task Role');
		assert.match(secDoc!.body, /169\.254\.170\.2/, 'Must document link-local container credentials endpoint');
		assert.match(secDoc!.body, /AWS_CONTAINER_CREDENTIALS_RELATIVE_URI/, 'Must document credential env var');
		assert.match(secDoc!.body, /readonlyRootFilesystem/, 'Must document read-only root filesystems');
	});

	test('deployments documents capacity boundaries, circuit breakers, and CodeDeploy', () => {
		assert.ok(deployDoc, 'ecs/deployments lesson must exist');
		assert.match(deployDoc!.body, /minimumHealthyPercent/, 'Must explain minimumHealthyPercent');
		assert.match(deployDoc!.body, /maximumPercent/, 'Must explain maximumPercent');
		assert.match(deployDoc!.body, /DeploymentCircuitBreaker/, 'Must document Deployment Circuit Breaker');
		assert.match(deployDoc!.body, /CodeDeploy/, 'Must document CodeDeploy blue/green deployments');
	});

	test('capacity-providers documents Managed Scaling, M formula, and instance draining', () => {
		assert.ok(capDoc, 'ecs/capacity-providers lesson must exist');
		assert.match(capDoc!.body, /CapacityProviderReservation/, 'Must explain CapacityProviderReservation metric');
		assert.match(capDoc!.body, /DRAINING/, 'Must document container instance draining');
		assert.match(capDoc!.body, /binpack/, 'Must explain binpack placement strategy');
		assert.match(capDoc!.body, /distinctInstance/, 'Must document placement constraints');
	});

	test('circuit-breaker incident documents reproducible failure evidence and zero downtime', () => {
		assert.ok(incidentDoc, 'ecs-circuit-breaker-rollback incident must exist');
		assert.match(incidentDoc!.body, /Target\.ResponseCodeMismatch/, 'Must document target response code mismatch');
		assert.match(incidentDoc!.body, /deployment circuit breaker has detected that a deployment failed/, 'Must capture real service event');
		assert.match(incidentDoc!.body, /failedTasks 3/, 'Must capture failure threshold');
	});
});

describe('AWS Batch curriculum technical depth and operational accuracy', () => {
	const batchComps = allComps.filter((c) => c.domain === 'batch');
	const archDoc = publishedDocs.find((p) => p.url === '/batch/architecture/');
	const allocDoc = publishedDocs.find((p) => p.url === '/batch/allocation-strategies/');
	const arrayDoc = publishedDocs.find((p) => p.url === '/batch/array-jobs/');
	const fargateDoc = publishedDocs.find((p) => p.url === '/batch/fargate-vs-ec2/');
	const spotDoc = publishedDocs.find((p) => p.url === '/batch/spot-interruption/');
	const tshootDoc = publishedDocs.find((p) => p.url === '/batch/troubleshooting/');
	const mnpDoc = publishedDocs.find((p) => p.url === '/batch/multi-node-parallel/');
	const crashIncidentDoc = publishedDocs.find((p) => p.url === '/incidents/batch-exit-code-failure/');

	test('all 9 AWS Batch competencies are registered in competency catalog', () => {
		assert.equal(batchComps.length, 9, `Expected 9 AWS Batch competencies, found ${batchComps.length}`);
	});

	test('all 9 AWS Batch competencies have published content', () => {
		for (const comp of batchComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`Batch competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('architecture documents control plane, scheduler loop, and job state machine', () => {
		assert.ok(archDoc, 'batch/architecture lesson must exist');
		assert.match(archDoc!.body, /SUBMITTED.*PENDING.*RUNNABLE.*STARTING.*RUNNING/s, 'Must document job state lifecycle');
		assert.match(archDoc!.body, /Compute Environment/, 'Must document Compute Environments');
		assert.match(archDoc!.body, /Job Queue/, 'Must document Job Queues');
		assert.match(archDoc!.body, /Job Definition/, 'Must document Job Definitions');
	});

	test('allocation-strategies documents progressive on-demand and spot optimization', () => {
		assert.ok(allocDoc, 'batch/allocation-strategies lesson must exist');
		assert.match(allocDoc!.body, /BEST_FIT_PROGRESSIVE/, 'Must explain BEST_FIT_PROGRESSIVE');
		assert.match(allocDoc!.body, /BEST_FIT_PROGRESSIVE_ORDERED/, 'Must explain BEST_FIT_PROGRESSIVE_ORDERED');
		assert.match(allocDoc!.body, /SPOT_CAPACITY_OPTIMIZED/, 'Must explain SPOT_CAPACITY_OPTIMIZED');
		assert.match(allocDoc!.body, /SPOT_PRICE_CAPACITY_OPTIMIZED/, 'Must explain SPOT_PRICE_CAPACITY_OPTIMIZED');
		assert.match(allocDoc!.body, /SPOT_CAPACITY_OPTIMIZED_PRIORITIZED/, 'Must explain SPOT_CAPACITY_OPTIMIZED_PRIORITIZED');
		assert.match(allocDoc!.body, /optimal/, 'Must document optimal instance type keyword');
	});

	test('array-jobs documents AWS_BATCH_JOB_ARRAY_INDEX, dependencies, and real log evidence', () => {
		assert.ok(arrayDoc, 'batch/array-jobs lesson must exist');
		assert.match(arrayDoc!.body, /AWS_BATCH_JOB_ARRAY_INDEX/, 'Must document AWS_BATCH_JOB_ARRAY_INDEX');
		assert.match(arrayDoc!.body, /arrayProperties/, 'Must document arrayProperties parameter');
		assert.match(arrayDoc!.body, /N_TO_N/, 'Must document N_TO_N dependencies');
		assert.match(arrayDoc!.body, /SEQUENTIAL/, 'Must document SEQUENTIAL dependencies');
	});

	test('fargate-vs-ec2 documents compute models, GPU limits, and storage constraints', () => {
		assert.ok(fargateDoc, 'batch/fargate-vs-ec2 lesson must exist');
		assert.match(fargateDoc!.body, /16 vCPU/, 'Must document Fargate vCPU limit');
		assert.match(fargateDoc!.body, /200 GiB/, 'Must document Fargate ephemeral storage expansion limit');
		assert.match(fargateDoc!.body, /GPU/, 'Must document GPU compute constraints');
	});

	test('spot-interruption documents 2-minute warnings and evaluateOnExit retry rules', () => {
		assert.ok(spotDoc, 'batch/spot-interruption lesson must exist');
		assert.match(spotDoc!.body, /evaluateOnExit/, 'Must document evaluateOnExit retry rules');
		assert.match(spotDoc!.body, /attemptDurationSeconds/, 'Must document job timeout setting');
		assert.match(spotDoc!.body, /checkpoint/i, 'Must explain checkpointing strategy');
	});

	test('troubleshooting playbook documents exit code decoding and network routing', () => {
		assert.ok(tshootDoc, 'batch/troubleshooting lesson must exist');
		assert.match(tshootDoc!.body, /137/, 'Must document exit code 137 OOM-killer');
		assert.match(tshootDoc!.body, /139/, 'Must document exit code 139 segfault');
		assert.match(tshootDoc!.body, /143/, 'Must document exit code 143 SIGTERM');
		assert.match(tshootDoc!.body, /CannotPullContainerError/, 'Must explain image pull failures');
	});

	test('multi-node-parallel documents main-worker coordination and EFA networking', () => {
		assert.ok(mnpDoc, 'batch/multi-node-parallel lesson must exist');
		assert.match(mnpDoc!.body, /AWS_BATCH_JOB_MAIN_NODE_INDEX/, 'Must document main node index');
		assert.match(mnpDoc!.body, /nodeProperties/, 'Must explain nodeProperties schema');
		assert.match(mnpDoc!.body, /Elastic Fabric Adapter/, 'Must explain EFA networking');
	});

	test('batch exit code failure incident documents real container crash and log evidence', () => {
		assert.ok(crashIncidentDoc, 'batch-exit-code-failure incident must exist');
		assert.match(crashIncidentDoc!.body, /Essential container in task exited/, 'Must document statusReason');
		assert.match(crashIncidentDoc!.body, /exitCode.*1/i, 'Must document exit code 1');
		assert.match(crashIncidentDoc!.body, /evaluateOnExit/, 'Must explain fail-fast prevention');
	});
});

describe('AWS Lambda container images technical depth and operational accuracy', () => {
	const lambdaComps = allComps.filter((c) => c.domain === 'lambda');
	const archDoc = publishedDocs.find((p) => p.url === '/lambda/architecture/');
	const packDoc = publishedDocs.find((p) => p.url === '/lambda/packaging-and-runtimes/');
	const perfDoc = publishedDocs.find((p) => p.url === '/lambda/cold-starts-and-performance/');
	const secDoc = publishedDocs.find((p) => p.url === '/lambda/security-and-networking/');
	const tshootDoc = publishedDocs.find((p) => p.url === '/lambda/troubleshooting/');
	const readonlyIncidentDoc = publishedDocs.find((p) => p.url === '/incidents/lambda-readonly-filesystem/');

	test('all 8 AWS Lambda competencies are registered in competency catalog', () => {
		assert.equal(lambdaComps.length, 8, `Expected 8 AWS Lambda competencies, found ${lambdaComps.length}`);
	});

	test('all 8 AWS Lambda competencies have published content', () => {
		for (const comp of lambdaComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`Lambda competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('architecture documents Firecracker MicroVMs, Runtime API loop, and vCPU allocation', () => {
		assert.ok(archDoc, 'lambda/architecture lesson must exist');
		assert.match(archDoc!.body, /AWS_LAMBDA_RUNTIME_API/, 'Must document AWS_LAMBDA_RUNTIME_API');
		assert.match(archDoc!.body, /runtime\/invocation\/next/, 'Must document Runtime API next invocation endpoint');
		assert.match(archDoc!.body, /1,769 MB/, 'Must document 1,769 MB dedicated vCPU threshold');
		assert.match(archDoc!.body, /Firecracker/, 'Must explain Firecracker MicroVMs');
	});

	test('packaging documents base images, RIC, RIE emulator, and provenance flag', () => {
		assert.ok(packDoc, 'lambda/packaging-and-runtimes lesson must exist');
		assert.match(packDoc!.body, /awslambdaric/, 'Must document Runtime Interface Client');
		assert.match(packDoc!.body, /aws-lambda-rie/, 'Must document Runtime Interface Emulator');
		assert.match(packDoc!.body, /--provenance=false/, 'Must explain Docker Buildx provenance flag');
	});

	test('cold-starts documents Init Duration, 1769 MB dedicated vCPU, and Provisioned Concurrency', () => {
		assert.ok(perfDoc, 'lambda/cold-starts-and-performance lesson must exist');
		assert.match(perfDoc!.body, /Init Duration/, 'Must document Init Duration in REPORT lines');
		assert.match(perfDoc!.body, /Graviton2/, 'Must document AWS Graviton2 arm64 benefits');
		assert.match(perfDoc!.body, /Provisioned Concurrency/, 'Must explain Provisioned Concurrency');
	});

	test('cold-starts documents Lambda SnapStart for container images and regression prevents zip-only claims', () => {
		assert.ok(perfDoc, 'lambda/cold-starts-and-performance lesson must exist');
		assert.match(perfDoc!.body, /September 2, 2026/, 'Must document September 2, 2026 container image SnapStart launch');
		assert.match(perfDoc!.body, /SnapStart for functions packaged as container images|SnapStart for container images/i, 'Must document SnapStart container support');
		assert.match(perfDoc!.body, /Java|Python|\.NET/i, 'Must document supported managed runtimes');
		assert.match(perfDoc!.body, /Runtime Interface Client/i, 'Must document RIC custom container support');
		assert.match(perfDoc!.body, /afterRestore/i, 'Must document runtime lifecycle restore hooks');
		assert.match(perfDoc!.body, /CSPRNG|randomness/i, 'Must document cryptographic uniqueness');

		// Regression prevention: Ensure no documentation claims SnapStart is restricted to zip packages
		for (const doc of publishedDocs) {
			assert.doesNotMatch(
				doc.body,
				/SnapStart (is|remains) (currently )?restricted to zip/i,
				`Found obsolete claim that SnapStart is restricted to zip packages in ${doc.url}`,
			);
			assert.doesNotMatch(
				doc.body,
				/SnapStart.*zip packages only/i,
				`Found obsolete claim that SnapStart is zip packages only in ${doc.url}`,
			);
			assert.doesNotMatch(
				doc.body,
				/SnapStart.*only supported on zip/i,
				`Found obsolete claim that SnapStart is only supported on zip in ${doc.url}`,
			);
		}
	});

	test('security documents read-only root filesystem, /tmp quotas, and Hyperplane VPC ENIs', () => {
		assert.ok(secDoc, 'lambda/security-and-networking lesson must exist');
		assert.match(secDoc!.body, /read-only/, 'Must document read-only root filesystem');
		assert.match(secDoc!.body, /10,240 MiB/, 'Must document 10 GiB ephemeral storage maximum');
		assert.match(secDoc!.body, /Hyperplane/, 'Must document Hyperplane VPC ENIs');
	});

	test('troubleshooting playbook documents REPORT line analysis and exec format error', () => {
		assert.ok(tshootDoc, 'lambda/troubleshooting lesson must exist');
		assert.match(tshootDoc!.body, /REPORT RequestId/, 'Must document REPORT log line structure');
		assert.match(tshootDoc!.body, /exec format error/, 'Must document architecture mismatch error');
		assert.match(tshootDoc!.body, /InvalidParameterValueException/, 'Must explain image manifest rejection');
	});

	test('lambda read-only filesystem incident documents real EROFS error and scratch path redirection', () => {
		assert.ok(readonlyIncidentDoc, 'lambda-readonly-filesystem incident must exist');
		assert.match(readonlyIncidentDoc!.body, /Read-only file system/, 'Must document Read-only file system error');
		assert.match(readonlyIncidentDoc!.body, /TMPDIR/, 'Must explain TMPDIR redirection');
	});
});

describe('Red Hat OpenShift Service on AWS (ROSA) technical depth and operational accuracy', () => {
	const rosaComps = allComps.filter((c) => c.domain === 'rosa');
	const vsEksDoc = publishedDocs.find((p) => p.url === '/rosa/openshift-vs-eks/');
	const hcpDoc = publishedDocs.find((p) => p.url === '/rosa/architecture-hcp/');
	const ingressDoc = publishedDocs.find((p) => p.url === '/rosa/ingress-and-routes/');
	const sccDoc = publishedDocs.find((p) => p.url === '/rosa/security-context-constraints/');
	const gitopsDoc = publishedDocs.find((p) => p.url === '/rosa/gitops-and-pipelines/');
	const sccIncidentDoc = publishedDocs.find((p) => p.url === '/incidents/rosa-scc-uid-rejection/');

	test('all 6 ROSA competencies are registered in competency catalog', () => {
		assert.equal(rosaComps.length, 6, `Expected 6 ROSA competencies, found ${rosaComps.length}`);
	});

	test('all 6 ROSA competencies have published content', () => {
		for (const comp of rosaComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`ROSA competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('architecture-hcp documents Hosted Control Planes, STS IAM roles, and AWS PrivateLink', () => {
		assert.ok(hcpDoc, 'rosa/architecture-hcp lesson must exist');
		assert.match(hcpDoc!.body, /Hosted Control Planes/, 'Must explain Hosted Control Planes');
		assert.match(hcpDoc!.body, /Security Token Service/, 'Must explain STS IAM roles');
		assert.match(hcpDoc!.body, /PrivateLink/, 'Must explain AWS PrivateLink networking');
		assert.match(hcpDoc!.body, /m5\.xlarge/, 'Must document Classic node footprint');
		assert.match(hcpDoc!.body, /L-1216C47A/, 'Must document EC2 quota L-1216C47A');
		assert.match(hcpDoc!.body, /32 vCPU/, 'Must document 32 vCPU minimum quota for HCP');
		assert.match(hcpDoc!.body, /0\.25\/hr/, 'Must document HCP cluster fee');
	});

	test('ingress-and-routes documents OpenShift Routes, TLS termination, and AWS NLB', () => {
		assert.ok(ingressDoc, 'rosa/ingress-and-routes lesson must exist');
		assert.match(ingressDoc!.body, /route\.openshift\.io/, 'Must document Route CR');
		assert.match(ingressDoc!.body, /passthrough/i, 'Must document Passthrough TLS');
		assert.match(ingressDoc!.body, /Network Load Balancer/, 'Must document AWS NLB integration');
		assert.match(ingressDoc!.body, /IngressController/, 'Must document IngressController operator');
	});

	test('gitops-and-pipelines documents Argo CD, Tekton, and internal registry', () => {
		assert.ok(gitopsDoc, 'rosa/gitops-and-pipelines lesson must exist');
		assert.match(gitopsDoc!.body, /Argo CD/, 'Must document OpenShift GitOps');
		assert.match(gitopsDoc!.body, /Tekton/, 'Must document OpenShift Pipelines');
		assert.match(gitopsDoc!.body, /Buildah/, 'Must document rootless image builds');
	});

	test('scc incident documents restricted-v2 dynamic UID violations and remediation', () => {
		assert.ok(sccIncidentDoc, 'rosa-scc-uid-rejection incident must exist');
		assert.match(sccIncidentDoc!.body, /restricted-v2/, 'Must document restricted-v2 SCC');
		assert.match(sccIncidentDoc!.body, /uid-range/, 'Must document dynamic UID range annotation');
		assert.match(sccIncidentDoc!.body, /anyuid/, 'Must explain anyuid SCC trade-offs');
	});
});

describe('Amazon ECR technical depth and operational accuracy', () => {
	const ecrComps = allComps.filter((c) => c.domain === 'ecr');
	const encDoc = publishedDocs.find((p) => p.url === '/ecr/encryption-and-security/');
	const scanDoc = publishedDocs.find((p) => p.url === '/ecr/image-scanning-and-compliance/');
	const kmsIncidentDoc = publishedDocs.find((p) => p.url === '/incidents/ecr-kms-pull-denied/');

	test('all 8 Amazon ECR competencies are registered in competency catalog', () => {
		assert.equal(ecrComps.length, 8, `Expected 8 Amazon ECR competencies, found ${ecrComps.length}`);
	});

	test('all 8 Amazon ECR competencies have published content', () => {
		for (const comp of ecrComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`ECR competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('encryption-and-security documents KMS CMK, DSSE, and cross-account policies', () => {
		assert.ok(encDoc, 'ecr/encryption-and-security lesson must exist');
		assert.match(encDoc!.body, /KMS_DSSE/, 'Must document Dual-layer KMS encryption');
		assert.match(encDoc!.body, /kms:Decrypt/, 'Must document kms:Decrypt requirement');
		assert.match(encDoc!.body, /aws:PrincipalOrgID/, 'Must document Organization-wide policy');
	});

	test('image-scanning documents Basic vs Enhanced scanning, Inspector v2, and EventBridge', () => {
		assert.ok(scanDoc, 'ecr/image-scanning-and-compliance lesson must exist');
		assert.match(scanDoc!.body, /Amazon Inspector/, 'Must document Amazon Inspector v2');
		assert.match(scanDoc!.body, /Clair/, 'Must document Clair deprecation');
		assert.match(scanDoc!.body, /CONTINUOUS_SCAN/, 'Must document continuous scanning');
		assert.match(scanDoc!.body, /EventBridge/, 'Must document EventBridge scanning events');
	});

	test('kms incident documents CannotPullContainerError and cross-account key delegation', () => {
		assert.ok(kmsIncidentDoc, 'ecr-kms-pull-denied incident must exist');
		assert.match(kmsIncidentDoc!.body, /CannotPullContainerError/, 'Must document CannotPullContainerError');
		assert.match(kmsIncidentDoc!.body, /kms:Decrypt/, 'Must document kms:Decrypt');
		assert.match(kmsIncidentDoc!.body, /ecsTaskExecutionRole/, 'Must document task execution role delegation');
	});
});

describe('AWS Fargate technical depth and operational accuracy', () => {
	const fargateComps = allComps.filter((c) => c.domain === 'fargate');
	const sizeDoc = publishedDocs.find((p) => p.url === '/fargate/task-sizes-and-limits/');
	const spotDoc = publishedDocs.find((p) => p.url === '/fargate/spot/');
	const storageDoc = publishedDocs.find((p) => p.url === '/fargate/ephemeral-storage/');
	const archDoc = publishedDocs.find((p) => p.url === '/fargate/architecture-and-internals/');
	const pvDoc = publishedDocs.find((p) => p.url === '/fargate/platform-versions-and-networking/');
	const spotIncidentDoc = publishedDocs.find((p) => p.url === '/incidents/fargate-spot-interruption-drain/');

	test('all 7 AWS Fargate competencies are registered in competency catalog', () => {
		assert.equal(fargateComps.length, 7, `Expected 7 AWS Fargate competencies, found ${fargateComps.length}`);
	});

	test('all 7 AWS Fargate competencies have published content', () => {
		for (const comp of fargateComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`Fargate competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('architecture-and-internals documents Firecracker MicroVM, dedicated kernel, and awsvpc ENI', () => {
		assert.ok(archDoc, 'fargate/architecture-and-internals lesson must exist');
		assert.match(archDoc!.body, /Firecracker/, 'Must explain Firecracker MicroVM');
		assert.match(archDoc!.body, /Dedicated Linux Kernel/, 'Must explain dedicated kernel boundary');
		assert.match(archDoc!.body, /awsvpc/, 'Must explain awsvpc network mode');
		assert.match(archDoc!.body, /169\.254\.170\.2/, 'Must document Task Metadata v4 endpoint');
	});

	test('platform-versions-and-networking documents PV 1.4.0, S3 Gateway endpoint, and ResourceInitializationError', () => {
		assert.ok(pvDoc, 'fargate/platform-versions-and-networking lesson must exist');
		assert.match(pvDoc!.body, /1\.4\.0/, 'Must document Platform Version 1.4.0');
		assert.match(pvDoc!.body, /LATEST/, 'Must explain LATEST alias behavior');
		assert.match(pvDoc!.body, /com\.amazonaws\.<region>\.s3/, 'Must document S3 Gateway Endpoint requirement');
		assert.match(pvDoc!.body, /ResourceInitializationError/, 'Must diagnose ResourceInitializationError');
	});

	test('spot incident documents mismatched ALB deregistration delay and stopTimeout draining window', () => {
		assert.ok(spotIncidentDoc, 'fargate-spot-interruption-drain incident must exist');
		assert.match(spotIncidentDoc!.body, /SpotInterruption/, 'Must document SpotInterruption stopCode');
		assert.match(spotIncidentDoc!.body, /deregistration_delay/, 'Must document ALB deregistration delay');
		assert.match(spotIncidentDoc!.body, /stopTimeout/, 'Must document container stopTimeout');
		assert.match(spotIncidentDoc!.body, /HTTPCode_Target_5XX_Count/, 'Must document 5XX metric symptom');
	});
});

describe('AWS Elastic Beanstalk technical depth and operational accuracy', () => {
	const ebComps = allComps.filter((c) => c.domain === 'elastic-beanstalk');
	const stdDeployDoc = publishedDocs.find((p) => p.url === '/elastic-beanstalk/standard-deployments-and-hooks/');
	const clusterArchDoc = publishedDocs.find((p) => p.url === '/elastic-beanstalk/cluster-architecture-and-economics/');

	test('all 5 Elastic Beanstalk competencies are registered in competency catalog', () => {
		assert.equal(ebComps.length, 5, `Expected 5 Elastic Beanstalk competencies, found ${ebComps.length}`);
	});

	test('all 5 Elastic Beanstalk competencies have published content', () => {
		for (const comp of ebComps) {
			const pages = pagesByCompetency.get(comp.id) ?? [];
			const status = classifyCompetency(pages);
			assert.notEqual(
				status.type,
				'planned',
				`Elastic Beanstalk competency ${comp.id} ("${comp.title}") has no published content and was marked planned`,
			);
		}
	});

	test('standard-deployments-and-hooks documents policies, .platform hooks, and eb-engine logs', () => {
		assert.ok(stdDeployDoc, 'elastic-beanstalk/standard-deployments-and-hooks lesson must exist');
		assert.match(stdDeployDoc!.body, /RollingWithAdditionalBatch/, 'Must document RollingWithAdditionalBatch');
		assert.match(stdDeployDoc!.body, /Immutable/, 'Must document Immutable deployment');
		assert.match(stdDeployDoc!.body, /\.platform\/hooks/, 'Must document .platform hooks');
		assert.match(stdDeployDoc!.body, /eb-engine\.log/, 'Must document eb-engine.log');
	});

	test('cluster-architecture-and-economics documents EKS Auto Mode, ghost cluster retention, and comparisons', () => {
		assert.ok(clusterArchDoc, 'elastic-beanstalk/cluster-architecture-and-economics lesson must exist');
		assert.match(clusterArchDoc!.body, /EKS Auto Mode/, 'Must document EKS Auto Mode integration');
		assert.match(clusterArchDoc!.body, /3-hour|3 hours/i, 'Must document 3-hour ghost cluster retention');
		assert.match(clusterArchDoc!.body, /\$0\.10\/hr/, 'Must document EKS cluster pricing');
	});
});

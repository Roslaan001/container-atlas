// The service chooser's rules, in one place. The interactive chooser (components/ServiceChooser.astro) runs
// them in the browser, and the "Every rule" table on the choosing-a-service page (components/ChooserRules.astro)
// is generated from them, so the published rules are always the rules the chooser applies.
// Prices quoted in the rules come from content/pricing/prices.json through feesFromPrices().

export type Service = 'ecs' | 'eks' | 'lambda' | 'batch' | 'beanstalk' | 'rosa';
export type Answers = Record<string, string | undefined>;
export const SERVICE_ORDER: Service[] = ['ecs', 'eks', 'lambda', 'batch', 'beanstalk', 'rosa'];

export const NAMES: Record<Service, string> = {
	ecs: 'Amazon ECS on Fargate',
	eks: 'Amazon EKS (Auto Mode)',
	lambda: 'AWS Lambda with a container image',
	batch: 'AWS Batch',
	beanstalk: 'AWS Elastic Beanstalk',
	rosa: 'Red Hat OpenShift Service on AWS (ROSA)',
};
export const SHORT: Record<Service, string> = { ecs: 'ECS', eks: 'EKS', lambda: 'Lambda', batch: 'Batch', beanstalk: 'Beanstalk', rosa: 'ROSA' };

export interface Fees {
	eksCluster: string;
	rosaCluster: string;
	rosaWorker: string;
	rosaChecked: string;
}
interface PriceFile {
	rosa: { cluster_per_hour: number; worker_per_4_vcpu_hour: number; checked_on: string };
	regions: Record<string, { eks: { cluster_hour?: number } }>;
}
/** The fees the rules quote, from the estimator's price file. */
export function feesFromPrices(prices: PriceFile): Fees {
	const eks = Object.values(prices.regions)
		.map((r) => r.eks.cluster_hour)
		.filter((v): v is number => v !== undefined);
	return {
		// The rules say "at least", so the lowest Region's fee is the honest figure.
		eksCluster: Math.min(...eks).toFixed(2),
		rosaCluster: String(prices.rosa.cluster_per_hour),
		rosaWorker: String(prices.rosa.worker_per_4_vcpu_hour),
		rosaChecked: prices.rosa.checked_on,
	};
}

export interface Rule {
	id: string;
	/** The answer that triggers it, as the rules table words it. */
	label: string;
	when: (a: Answers) => boolean;
	/** +3/+2 strong reason for, +1 reason for, -1 reason against, -3 disqualifying. */
	effects: Partial<Record<Service, number>>;
	/** The full reason, shown with each recommendation. */
	why: string;
	/** A one-line reason for the rules table. */
	brief: string;
}

export function rules(f: Fees): Rule[] {
	return [
		{ id: 'web-hosts', label: 'Long-running web service', when: (a) => a.shape === 'web', effects: { ecs: 2, eks: 1, beanstalk: 1, rosa: 1, batch: -3 },
			why: 'Long-running services need an orchestrator that keeps them running behind a load balancer. Batch runs jobs to completion.',
			brief: 'Services need an orchestrator that keeps them running behind a load balancer. Batch runs jobs to completion.' },
		{ id: 'event-lambda', label: 'Event-driven, quick requests', when: (a) => a.shape === 'event', effects: { lambda: 2, ecs: 1 },
			why: 'Short, event-driven work is what Lambda is built for; ECS can also consume queues with tasks that scale on queue depth.',
			brief: "Lambda's model; ECS tasks can also scale on queue depth." },
		{ id: 'batch-batch', label: 'Batch jobs', when: (a) => a.shape === 'batch', effects: { batch: 2, ecs: 1, eks: 1, beanstalk: -1 },
			why: 'AWS Batch queues, schedules and retries jobs and scales compute to the queue. Plain ECS tasks or Kubernetes Jobs work for simpler cases.',
			brief: 'Batch queues, schedules, retries and scales compute to the queue.' },
		{ id: 'long-jobs', label: 'Batch jobs longer than 30 minutes', when: (a) => a.shape === 'batch' && a.duration === 'long', effects: { batch: 1 },
			why: 'Long jobs need queuing, retries and capacity that scales with the queue. AWS Batch provides all three; on plain ECS or Kubernetes you build them yourself.',
			brief: 'Long jobs need queues, retries and scaling, which Batch provides and the others leave to you.' },
		{ id: 'gpu', label: 'GPU or large-scale compute', when: (a) => a.shape === 'gpu', effects: { batch: 2, eks: 1, lambda: -3, ecs: -1 },
			why: 'Lambda has no GPUs. Fargate has no GPUs either, so GPU work needs EC2 capacity: AWS Batch or EKS manage that for you; ECS needs EC2-based capacity.',
			brief: 'No GPUs on Lambda or Fargate.' },
		{ id: 'long-running', label: 'Requests or jobs longer than 30 minutes', when: (a) => a.duration === 'long', effects: { lambda: -3 },
			why: 'A standard Lambda invocation can run for at most 15 minutes (Lambda quotas, checked 2026-11-23).',
			brief: "Lambda's maximum timeout." },
		{ id: 'spiky-idle', label: 'Spiky traffic, idle time is expensive', when: (a) => a.traffic === 'spiky', effects: { lambda: 2, eks: -1, rosa: -1 },
			why: `Lambda costs nothing while idle. An EKS cluster costs US$${f.eksCluster} per hour for the control plane even when empty; ROSA adds a cluster fee too.`,
			brief: 'Lambda is free while idle; EKS and ROSA have hourly cluster fees.' },
		{ id: 'steady', label: 'Steady traffic', when: (a) => a.traffic === 'steady', effects: { ecs: 1, eks: 1 },
			why: 'With steady traffic, always-on compute is usually cheaper per request than per-invocation pricing.',
			brief: 'Always-on compute is usually cheaper per request at steady load.' },
		{ id: 'k8s-none', label: 'No Kubernetes experience or need', when: (a) => a.k8s === 'none', effects: { eks: -1, rosa: -1, ecs: 1 },
			why: 'Kubernetes is a large API to learn and operate. ECS has fewer concepts and no cluster to upgrade.',
			brief: 'Fewer concepts, no cluster version to upgrade.' },
		{ id: 'k8s-required', label: 'Kubernetes API required', when: (a) => a.k8s === 'required', effects: { eks: 3, rosa: 1, ecs: -1, beanstalk: -1 },
			why: 'If you need the Kubernetes API, EKS and ROSA provide it directly. Elastic Beanstalk Cluster Mode also runs applications on EKS, but you configure them through Elastic Beanstalk.',
			brief: 'Only EKS and ROSA give you the Kubernetes API directly.' },
		{ id: 'small-team', label: 'Small team, no platform engineers', when: (a) => a.ops === 'small', effects: { ecs: 1, lambda: 1, beanstalk: 1, eks: -1, rosa: -1 },
			why: 'Fewer moving parts to own. EKS Auto Mode manages nodes and the core add-ons, but Kubernetes version upgrades and everything you install into the cluster remain your job.',
			brief: 'Less to own.' },
		{ id: 'platform-team', label: 'Dedicated platform team', when: (a) => a.ops === 'platform', effects: { eks: 1 },
			why: 'A platform team can run a shared EKS cluster for many applications and spread its fixed cost.',
			brief: 'A shared cluster spreads the fixed cost over many applications.' },
		{ id: 'openshift', label: 'Standardised on OpenShift', when: (a) => a.org === 'openshift', effects: { rosa: 3, eks: -1 },
			why: `ROSA is managed OpenShift on AWS, run jointly by Red Hat and AWS. ROSA with hosted control planes charges a US$${f.rosaCluster} per hour cluster fee plus US$${f.rosaWorker} per hour per 4 worker vCPUs, on top of AWS infrastructure (ROSA pricing page, checked ${f.rosaChecked}). EKS is Kubernetes without OpenShift's own APIs and tooling, so OpenShift manifests and workflows would need changes.`,
			brief: "Managed OpenShift on AWS. EKS lacks OpenShift's own APIs and tooling." },
		{ id: 'paas', label: 'Want a PaaS', when: (a) => a.org === 'paas', effects: { beanstalk: 3, ecs: 1 },
			why: 'Elastic Beanstalk takes your application, including plain source code on its language platforms, and runs the infrastructure. ECS Express Mode gives a similar one-command experience, but you build and push a container image first.',
			brief: 'Beanstalk deploys your application, even plain source code; ECS Express Mode is as quick but needs a container image.' },
	];
}

export function changes(f: Fees): Record<Service, string> {
	return {
		ecs: 'Choose something else if you need the Kubernetes API, need to scale to zero cost between rare requests, or are running batch jobs at scale.',
		eks: `Choose something else if nobody on the team will own Kubernetes version upgrades and the tools you install into the cluster, or if paying at least US$${f.eksCluster} per hour per cluster for the control plane is significant for you.`,
		lambda: 'Choose something else if any request can run longer than 30 minutes, the image is larger than 10 GB uncompressed, you need GPUs, or traffic is steady enough that always-on compute is cheaper.',
		batch: 'Choose something else for anything that serves requests: Batch runs jobs to completion; it is not a service host.',
		beanstalk: 'Choose something else if you need fine control over orchestration, or your team already knows ECS or EKS well enough to use them directly. Beanstalk Cluster environments also carry EKS fixed costs: in our test, about US$0.36 per hour for two small replicas, and the cluster stays (and charges) for about three hours after the last environment is gone.',
		rosa: 'Choose something else unless OpenShift itself (its developer tooling, security model or Red Hat support) is a requirement: ROSA adds service fees on top of the infrastructure.',
	};
}

/** Each question, its possible answers (the form's radio values), and what answering it can change. */
export const QUESTIONS = [
	{ name: 'shape', options: ['web', 'event', 'batch', 'gpu'], label: 'what the workload does', changes: 'it can rule out Batch for services, or Lambda for GPU work' },
	{ name: 'duration', options: ['short', 'long'], label: 'how long one piece of work runs', changes: 'anything over 30 minutes rules out Lambda' },
	{ name: 'traffic', options: ['steady', 'spiky'], label: 'traffic shape', changes: 'idle periods favour Lambda; steady traffic favours always-on compute' },
	{ name: 'k8s', options: ['none', 'some', 'required'], label: 'Kubernetes', changes: 'needing the Kubernetes API moves EKS to the top' },
	{ name: 'ops', options: ['small', 'platform'], label: 'who runs it', changes: 'a small team favours fewer moving parts' },
	{ name: 'org', options: ['none', 'openshift', 'paas'], label: 'organisation constraints', changes: 'OpenShift or a PaaS preference changes the leader' },
];

/** Answer combinations worth pointing out, so the user can check what they meant. */
export const CONTRADICTIONS: { when: (a: Answers) => boolean; note: string }[] = [
	{ when: (a) => a.shape === 'event' && a.duration === 'long',
		note: 'Check your answers: work that "finishes quickly" but runs for more than 30 minutes. If each piece really runs that long, it is a batch job or a long-running service.' },
	{ when: (a) => a.shape === 'web' && a.duration === 'short' && a.traffic === 'spiky',
		note: 'A web app with short requests and long idle periods fits both Lambda and an always-on service. Compare the two in the cost estimator.' },
	{ when: (a) => a.org === 'openshift' && a.k8s === 'none',
		note: 'Check your answers: the organisation runs OpenShift, which is Kubernetes, but the team has no Kubernetes experience. ROSA still needs people who know OpenShift.' },
];

export type Tier = 'Strong fit' | 'Possible fit' | 'Weak fit' | 'Poor fit';
export interface Evaluation {
	/** The answers that were used: known questions with one of their options. Anything else counts as unanswered. */
	answers: Answers;
	fired: Rule[];
	score: Record<Service, number>;
	reasons: Record<Service, { delta: number; why: string }[]>;
	/** A −3 effect rules a service out, whatever its total. */
	disqualified: Record<Service, boolean>;
	tier: Record<Service, Tier>;
	/** Every service: ruled-out ones last, then by score, then in SERVICE_ORDER, so the order is always the same. */
	order: Service[];
	skipped: typeof QUESTIONS;
	/** The two best services that aren't ruled out, when they're tied or one point apart. */
	closeCall: { first: Service; second: Service; tied: boolean } | null;
	contradictions: string[];
}

const each = <T>(f: (s: Service) => T) => Object.fromEntries(SERVICE_ORDER.map((s) => [s, f(s)])) as Record<Service, T>;

/** Runs the rules on a set of answers. The chooser renders exactly this, so tests of it are tests of the page. */
export function evaluate(input: Answers, ruleList: Rule[]): Evaluation {
	const answers: Answers = {};
	for (const q of QUESTIONS) {
		const v = input[q.name];
		if (v !== undefined && q.options.includes(v)) answers[q.name] = v;
	}
	const fired = ruleList.filter((r) => r.when(answers));
	const score = each(() => 0);
	const reasons = each(() => [] as { delta: number; why: string }[]);
	for (const r of fired) {
		for (const s of SERVICE_ORDER) {
			const d = r.effects[s];
			if (d === undefined) continue;
			score[s] += d;
			reasons[s].push({ delta: d, why: r.why });
		}
	}
	const disqualified = each((s) => reasons[s].some((x) => x.delta <= -3));
	const tier = each<Tier>((s) => (disqualified[s] ? 'Poor fit' : score[s] >= 3 ? 'Strong fit' : score[s] >= 1 ? 'Possible fit' : 'Weak fit'));
	const order = [...SERVICE_ORDER].sort(
		(x, y) => Number(disqualified[x]) - Number(disqualified[y]) || score[y] - score[x] || SERVICE_ORDER.indexOf(x) - SERVICE_ORDER.indexOf(y),
	);
	const ranked = order.filter((s) => !disqualified[s]);
	const closeCall =
		ranked.length > 1 && score[ranked[0]] - score[ranked[1]] <= 1
			? { first: ranked[0], second: ranked[1], tied: score[ranked[0]] === score[ranked[1]] }
			: null;
	return {
		answers,
		fired,
		score,
		reasons,
		disqualified,
		tier,
		order,
		skipped: QUESTIONS.filter((q) => !answers[q.name]),
		closeCall,
		contradictions: CONTRADICTIONS.filter((c) => c.when(answers)).map((c) => c.note),
	};
}

/** "ECS +2; EKS, Beanstalk, ROSA +1; Batch −3" */
export function effectText(effects: Rule['effects']): string {
	const groups = new Map<number, Service[]>();
	for (const s of SERVICE_ORDER) {
		const d = effects[s];
		if (d !== undefined) groups.set(d, [...(groups.get(d) ?? []), s]);
	}
	return [...groups.entries()]
		.sort((a, b) => b[0] - a[0])
		.map(([d, ss]) => `${ss.map((s) => SHORT[s]).join(', ')} ${d > 0 ? '+' : '−'}${Math.abs(d)}`)
		.join('; ');
}

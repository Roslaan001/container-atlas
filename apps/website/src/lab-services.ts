// Which service each docs section's labs belong to, and how labs are grouped per service. Plain data and pure
// functions with no Astro imports, so the site (through labs.ts), the content checks (scripts/check-content.mjs)
// and the tests all use this one copy.
import { SERVICE_ORDER, type Service } from './chooser.ts';

/** Docs section (first path segment) → section name. Order is the Labs page order. */
export const SECTION: Record<string, string> = {
	foundations: 'Foundations',
	sandbox: 'Hosted sandbox',
	ecs: 'Amazon ECS',
	eks: 'Amazon EKS',
	lambda: 'Lambda',
	batch: 'AWS Batch',
	'elastic-beanstalk': 'Elastic Beanstalk',
	rosa: 'ROSA',
	ecr: 'Amazon ECR',
	fargate: 'AWS Fargate',
	architecture: 'Architecture',
	docker: 'Docker',
};

/** Docs section → the chooser service a lab in that section teaches. Sections not listed teach none. */
export const SERVICE_OF_SECTION: Record<string, Service> = {
	ecs: 'ecs',
	eks: 'eks',
	lambda: 'lambda',
	batch: 'batch',
	'elastic-beanstalk': 'beanstalk',
	rosa: 'rosa',
};

/** How pages name each service, for the check that no page claims a service has no lab when it has one. */
export const SERVICE_MENTION: Record<Service, { name: string; re: RegExp }> = {
	ecs: { name: 'Amazon ECS', re: /\bECS\b|Elastic Container Service/ },
	eks: { name: 'Amazon EKS', re: /\bEKS\b|Elastic Kubernetes Service/ },
	lambda: { name: 'AWS Lambda', re: /\bLambda\b/ },
	batch: { name: 'AWS Batch', re: /\bBatch\b/ },
	beanstalk: { name: 'Elastic Beanstalk', re: /Beanstalk/ },
	rosa: { name: 'ROSA', re: /\bROSA\b|OpenShift/ },
};

export const STATUS: Record<string, string> = {
	draft: 'Draft',
	reviewed: 'Reviewed',
	'locally-tested': 'Locally tested',
	'aws-verified': 'AWS verified',
	'needs-revalidation': 'Needs revalidation',
};

/** What the grouping needs to know about one published lab. */
export interface LabSource {
	section: string;
	title: string;
	url: string;
	status: string;
	duration_minutes: number;
}
export interface LabRef {
	title: string;
	url: string;
	status: string;
	statusLabel: string;
}

/** Labs in Labs page order: by section, then shortest first, then by title (so the order never depends on input order). */
export function sortLabs<T extends LabSource>(labs: T[]): T[] {
	const order = Object.keys(SECTION);
	return [...labs].sort(
		(x, y) => order.indexOf(x.section) - order.indexOf(y.section) || x.duration_minutes - y.duration_minutes || x.title.localeCompare(y.title),
	);
}

/** For each chooser service, its labs (possibly none), in Labs page order. */
export function groupLabsByService(labs: LabSource[]): Record<Service, LabRef[]> {
	const out = Object.fromEntries(SERVICE_ORDER.map((s) => [s, [] as LabRef[]])) as Record<Service, LabRef[]>;
	for (const l of sortLabs(labs)) {
		const s = SERVICE_OF_SECTION[l.section];
		if (s) out[s].push({ title: l.title, url: l.url, status: l.status, statusLabel: STATUS[l.status] ?? l.status });
	}
	return out;
}

// Pricing calculator: Pure domain logic and arithmetic for container workloads on AWS.
// Used by apps/website/src/pages/pricing.astro and tested by apps/website/test/pricing.test.ts.

export type Arch = 'x86' | 'arm';

export interface Instance {
	usd_per_hour: number;
	vcpu: number;
	memory_gib: number;
	arm: boolean;
	eks_auto_mode_fee_per_hour?: number;
}

export interface Region {
	name: string;
	fargate: Partial<Record<Arch, { vcpu_hour: number; gb_hour: number }>>;
	lambda: Partial<Record<Arch, { gb_second: number; request: number }>>;
	eks: { cluster_hour?: number; fargate_vcpu_hour?: number; fargate_gb_hour?: number };
	alb: { hour: number; lcu_hour: number };
	nat: { hour: number; gb: number };
	ipv4_hour: number;
	ebs_gp3_gb_month: number;
	data_transfer: { out_tiers: [number, number][]; inter_az_gb: number };
	logs: { ingest_gb: number; storage_gb_month: number };
	ecr_gb_month: number;
	instances: Record<string, Instance>;
	rds: {
		engines: Record<string, Record<string, { single_az_hour: number; multi_az_hour?: number }>>;
		gp3_gb_month?: number;
		gp3_multi_az_gb_month?: number;
		aurora_gb_month?: number;
		aurora_per_million_io?: number;
	};
	elasticache: Record<string, Record<string, number>>;
}

export interface Prices {
	priced_on: string;
	rosa: {
		cluster_per_hour: number;
		worker_per_4_vcpu_hour: number;
		min_workers: number;
		source?: string;
		checked_on?: string;
		regions?: string[];
		regions_source?: string;
		regions_checked_on?: string;
	};
	regions: Record<string, Region>;
}

export type Group = 'Compute' | 'Platform fees' | 'Database' | 'Cache' | 'Networking' | 'Operations';
export type Line = { group: Group; item: string; how: string; usd: number };
export type Result = { lines: Line[]; notes: string[]; unavailable?: string };
export type Tier = { name: string; copies: number; vcpu: number; mem: number };

export const GROUPS: Group[] = ['Compute', 'Platform fees', 'Database', 'Cache', 'Networking', 'Operations'];

export const PLATFORMS: Record<string, string> = {
	'ecs-fargate': 'ECS on Fargate',
	'ecs-ec2': 'ECS on EC2',
	'eks-auto': 'EKS Auto Mode',
	'eks-mng': 'EKS, managed node groups',
	'eks-fargate': 'EKS on Fargate',
	beanstalk: 'Elastic Beanstalk',
	rosa: 'ROSA (hosted control planes)',
	lambda: 'Lambda',
};

// Default root volume per node, in GiB, for each node-based platform.
export const NODE_DISK: Record<string, { gb: number; what: string }> = {
	'ecs-ec2': { gb: 30, what: 'the ECS-optimized Amazon Linux 2023 AMI' },
	'eks-auto': { gb: 80, what: 'the default EKS Auto Mode NodeClass (read from a cluster on 2026-11-21)' },
	'eks-mng': { gb: 20, what: 'a managed node group without a launch template' },
	beanstalk: { gb: 8, what: 'Elastic Beanstalk on Amazon Linux 2023' },
	rosa: { gb: 300, what: 'ROSA hosted control planes worker nodes' },
};

// EKS on Fargate: largest pod, and the memory Fargate adds for Kubernetes components.
export const EKS_FARGATE = { max_vcpu: 16, overhead_gb: 0.25 };

export const PRESETS: Record<string, Record<string, string>> = {
	'three-tier': { web: '1', webCopies: '2', webCpu: '0.5', webMem: '1', app: '1', appCopies: '2', appCpu: '1', appMem: '2', db: 'postgres', dbClass: 'db.t4g.medium', dbHa: '1', dbGb: '50', cache: 'none', jobs: '0', alb: '1', nat: '1' },
	'web-db': { web: '1', webCopies: '2', webCpu: '0.5', webMem: '1', app: '0', db: 'postgres', dbClass: 'db.t4g.small', dbHa: '0', dbGb: '20', cache: 'none', jobs: '0', alb: '1', nat: '1' },
	single: { web: '1', webCopies: '2', webCpu: '0.5', webMem: '1', app: '0', db: 'none', cache: 'none', jobs: '0', alb: '1', nat: '1' },
	jobs: { web: '0', app: '0', db: 'none', cache: 'none', jobs: '1', alb: '0', nat: '1' },
};

export const usd = (n: number) =>
	n === 0 ? 'US$0.00' : n < 0.01 ? 'under US$0.01' : `US$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const rate = (n: number) => `$${Number(n.toPrecision(4))}`;
export const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });
export const plural = (n: number, w: string) => `${fmt(n)} ${w}${n === 1 ? '' : w.endsWith('s') ? 'es' : 's'}`;

// Fargate sizes: vCPU → allowable memory (GB) ranges.
const range = (a: number, b: number, s: number) => Array.from({ length: Math.round((b - a) / s) + 1 }, (_, i) => a + i * s);
export const FARGATE_SIZES: [number, number[]][] = [
	[0.25, [0.5, 1, 2]],
	[0.5, range(1, 4, 1)],
	[1, range(2, 8, 1)],
	[2, range(4, 16, 1)],
	[4, range(8, 30, 1)],
	[8, range(16, 60, 4)],
	[16, range(32, 120, 8)],
];

export function fargateSize(vcpu: number, mem: number, maxVcpu = 16): { vcpu: number; mem: number } | null {
	for (const [c, mems] of FARGATE_SIZES) {
		if (c < vcpu || c > maxVcpu) continue;
		const m = mems.find((x) => x >= mem);
		if (m !== undefined) return { vcpu: c, mem: m };
	}
	return null;
}

export interface Workload {
	tiers: Tier[];
	hours: number;
	arch: Arch;
	azs: number;
	itype: string;
	nodes: number;
	requests: number;
	duration: number;
	db: string;
	dbClass: string;
	dbHa: boolean;
	dbGb: number;
	dbIo: number;
	cache: string;
	cacheType: string;
	cacheNodes: number;
	jobs: { count: number; hours: number; vcpu: number; mem: number } | null;
	alb: boolean;
	gatewaySharedServices?: number;
	lcu: number;
	nat: boolean;
	natGb: number;
	outGb: number;
	freeOutGb?: boolean;
	azGb: number;
	logIn: number;
	logStore: number;
	ecrGb: number;
}

export class Unavailable extends Error {}

export function estimate(platform: string, regionId: string, w: Workload, P: Prices): Result {
	const r = P.regions[regionId];
	if (!r) return { lines: [], notes: [], unavailable: `Region ${regionId} not found.` };
	const H = w.hours;
	const lines: Line[] = [];
	const notes: string[] = [];
	const add = (group: Group, item: string, how: string, usd: number) => lines.push({ group, item, how, usd });
	let albs = w.alb ? 1 : 0;

	try {
		// Compute and platform fees.
		if (platform === 'ecs-fargate' || platform === 'eks-fargate') {
			const eks = platform === 'eks-fargate';
			const arch: Arch = eks ? 'x86' : w.arch;
			const f = eks
				? r.eks.fargate_vcpu_hour && r.eks.fargate_gb_hour ? { vcpu_hour: r.eks.fargate_vcpu_hour, gb_hour: r.eks.fargate_gb_hour } : undefined
				: r.fargate[arch];
			if (!f) throw new Unavailable(eks ? 'EKS on Fargate isn’t offered in this Region.' : 'Fargate on Arm isn’t offered in this Region.');
			for (const t of w.tiers) {
				const size = fargateSize(t.vcpu, t.mem + (eks ? EKS_FARGATE.overhead_gb : 0), eks ? EKS_FARGATE.max_vcpu : 16);
				if (!size) throw new Unavailable(`${t.name}: ${fmt(t.vcpu)} vCPU and ${fmt(t.mem)} GB is larger than ${eks ? 'an EKS Fargate pod' : 'a Fargate task'} can be.`);
				const sized = size.vcpu !== t.vcpu || size.mem !== t.mem ? ` (billed as ${fmt(size.vcpu)} vCPU, ${fmt(size.mem)} GB)` : '';
				add('Compute', `${t.name}: Fargate vCPU${sized}`, `${t.copies} × ${fmt(size.vcpu)} vCPU × ${fmt(H)} h × ${rate(f.vcpu_hour)}/vCPU-h`, t.copies * size.vcpu * H * f.vcpu_hour);
				add('Compute', `${t.name}: Fargate memory`, `${t.copies} × ${fmt(size.mem)} GB × ${fmt(H)} h × ${rate(f.gb_hour)}/GB-h`, t.copies * size.mem * H * f.gb_hour);
			}
			if (eks) {
				if (r.eks.cluster_hour === undefined) throw new Unavailable('Amazon EKS isn’t offered in this Region.');
				add('Platform fees', 'EKS cluster', `${fmt(H)} h × ${rate(r.eks.cluster_hour)}/h`, H * r.eks.cluster_hour);
				notes.push(`EKS on Fargate adds ${EKS_FARGATE.overhead_gb * 1024} MB to each pod for Kubernetes components, then rounds up to a Fargate size. It runs x86 pods only.`);
			} else notes.push('There is no extra charge for ECS itself.');
		} else if (platform === 'lambda') {
			const l = r.lambda[w.arch];
			if (!l) throw new Unavailable('Lambda on Arm isn’t offered in this Region.');
			for (const t of w.tiers) {
				const mb = Math.min(10240, Math.max(128, Math.ceil((t.mem * 1024) / 64) * 64));
				const gbs = w.requests * (w.duration / 1000) * (mb / 1024);
				add('Compute', `${t.name}: requests`, `${fmt(w.requests)} × ${rate(l.request * 1e6)} per million`, w.requests * l.request);
				add('Compute', `${t.name}: compute (${mb} MB)`, `${fmt(gbs)} GB-seconds × ${rate(l.gb_second)}/GB-s`, gbs * l.gb_second);
			}
			if (w.tiers.length) notes.push('Lambda bills per request and per GB-second, so its cost follows traffic: change the requests per month to see where it crosses the always-on platforms. Copies and vCPU are ignored; Lambda allocates CPU in proportion to memory.');
		} else {
			if (platform === 'rosa' && P.rosa.regions && !P.rosa.regions.includes(regionId)) {
				throw new Unavailable('ROSA with hosted control planes isn’t offered in this Region.');
			}
			const i = r.instances[w.itype];
			if (!i) throw new Unavailable(`${w.itype} isn’t offered in this Region. Pick another instance type.`);
			const disk = NODE_DISK[platform];
			let n: number;
			if (platform === 'beanstalk') {
				n = w.tiers.reduce((s, t) => s + t.copies, 0);
				for (const t of w.tiers) add('Compute', `${t.name}: EC2 ${w.itype}`, `${plural(t.copies, 'instance')} × ${fmt(H)} h × ${rate(i.usd_per_hour)}/h`, t.copies * H * i.usd_per_hour);
				// Every load-balanced environment gets its own load balancer by default.
				if (w.alb && w.tiers.length > 1) {
					albs = w.tiers.length;
					notes.push('Each Beanstalk environment creates its own load balancer by default, so there is one per tier. A shared load balancer is cheaper.');
				}
				notes.push('There is no extra charge for Elastic Beanstalk. Each instance runs one copy of the tier.');
			} else {
				const cpu = w.tiers.reduce((s, t) => s + t.copies * t.vcpu, 0);
				const mem = w.tiers.reduce((s, t) => s + t.copies * t.mem, 0);
				const min = Math.max(platform === 'rosa' ? P.rosa.min_workers : 1, w.tiers.length ? w.azs : 0);
				if (w.nodes > 0) n = Math.max(w.nodes, platform === 'rosa' ? P.rosa.min_workers : 1);
				else {
					n = Math.max(Math.ceil(cpu / (i.vcpu * 0.9)), Math.ceil(mem / (i.memory_gib * 0.8)), min);
					notes.push(`${plural(n, 'node')} of ${w.itype} fit ${fmt(cpu)} vCPU and ${fmt(mem)} GB of containers, with at least one node per Availability Zone.`);
				}
				add('Compute', `EC2 ${w.itype}`, `${plural(n, 'node')} × ${fmt(H)} h × ${rate(i.usd_per_hour)}/h`, n * H * i.usd_per_hour);
				if (platform.startsWith('eks')) {
					if (r.eks.cluster_hour === undefined) throw new Unavailable('Amazon EKS isn’t offered in this Region.');
					add('Platform fees', 'EKS cluster', `${fmt(H)} h × ${rate(r.eks.cluster_hour)}/h`, H * r.eks.cluster_hour);
				}
				if (platform === 'eks-auto') {
					const fee = i.eks_auto_mode_fee_per_hour;
					if (fee === undefined) throw new Unavailable(`EKS Auto Mode doesn’t offer ${w.itype} in this Region.`);
					add('Platform fees', 'EKS Auto Mode management', `${plural(n, 'node')} × ${fmt(H)} h × ${rate(fee)}/h`, n * H * fee);
				}
				if (platform === 'rosa') {
					add('Platform fees', 'ROSA cluster fee', `${fmt(H)} h × ${rate(P.rosa.cluster_per_hour)}/h`, H * P.rosa.cluster_per_hour);
					add('Platform fees', 'ROSA worker fee', `${plural(n, 'node')} × ${i.vcpu / 4} × ${fmt(H)} h × ${rate(P.rosa.worker_per_4_vcpu_hour)} per 4 vCPU-h`, n * (i.vcpu / 4) * H * P.rosa.worker_per_4_vcpu_hour);
					notes.push(`ROSA needs at least ${P.rosa.min_workers} worker nodes, and OpenShift's own components use more of each node than the 10% assumed here: check the node count.`);
				}
				if (platform === 'ecs-ec2') notes.push('There is no extra charge for ECS itself.');
			}
			if (n > 0) add('Compute', `Node disks (gp3, ${disk.gb} GiB each)`, `${plural(n, 'node')} × ${disk.gb} GB × ${fmt(H / 730)} month × ${rate(r.ebs_gp3_gb_month)}/GB-month`, n * disk.gb * (H / 730) * r.ebs_gp3_gb_month);
			notes.push(`Each node has a ${disk.gb} GiB root volume, the default for ${disk.what}.`);
		}

		// Background jobs run on Fargate through AWS Batch, whatever the platform.
		if (w.jobs) {
			const f = r.fargate[w.arch];
			if (!f) throw new Unavailable('Fargate on Arm isn’t offered in this Region.');
			const size = fargateSize(w.jobs.vcpu, w.jobs.mem);
			if (!size) throw new Unavailable('The batch job is larger than a Fargate task can be.');
			const jh = w.jobs.count * Math.max(w.jobs.hours, 1 / 60);
			add('Compute', 'Batch jobs: Fargate vCPU', `${fmt(w.jobs.count)} jobs × ${fmt(jh / Math.max(w.jobs.count, 1))} h × ${fmt(size.vcpu)} vCPU × ${rate(f.vcpu_hour)}/vCPU-h`, jh * size.vcpu * f.vcpu_hour);
			add('Compute', 'Batch jobs: Fargate memory', `${fmt(w.jobs.count)} jobs × ${fmt(jh / Math.max(w.jobs.count, 1))} h × ${fmt(size.mem)} GB × ${rate(f.gb_hour)}/GB-h`, jh * size.mem * f.gb_hour);
		}

		// Database.
		if (w.db !== 'none') {
			const cls = r.rds.engines[w.db]?.[w.dbClass];
			const aurora = w.db.startsWith('aurora');
			const label = { postgres: 'RDS for PostgreSQL', mysql: 'RDS for MySQL', 'aurora-postgresql': 'Aurora PostgreSQL', 'aurora-mysql': 'Aurora MySQL' }[w.db] ?? w.db;
			if (!cls) throw new Unavailable(`${label} doesn’t offer ${w.dbClass} in this Region.`);
			const months = H / 730;
			if (aurora) {
				const n = w.dbHa ? 2 : 1;
				add('Database', `${label} ${w.dbClass}`, `${plural(n, 'instance')} × ${fmt(H)} h × ${rate(cls.single_az_hour)}/h`, n * H * cls.single_az_hour);
				const gb = r.rds.aurora_gb_month!;
				add('Database', 'Aurora storage', `${fmt(w.dbGb)} GB × ${fmt(months)} month × ${rate(gb)}/GB-month`, w.dbGb * months * gb);
				const io = r.rds.aurora_per_million_io!;
				if (w.dbIo > 0) add('Database', 'Aurora I/O', `${fmt(w.dbIo)} million × ${rate(io)} per million`, w.dbIo * io);
				if (w.dbHa) notes.push('High availability on Aurora is a second instance (a replica) in another Availability Zone. Storage is shared, so it’s billed once.');
			} else {
				const hr = w.dbHa ? cls.multi_az_hour : cls.single_az_hour;
				if (hr === undefined) throw new Unavailable(`${label} ${w.dbClass} isn’t offered as Multi-AZ in this Region.`);
				add('Database', `${label} ${w.dbClass}${w.dbHa ? ', Multi-AZ' : ''}`, `${fmt(H)} h × ${rate(hr)}/h`, H * hr);
				const gb = w.dbHa ? r.rds.gp3_multi_az_gb_month! : r.rds.gp3_gb_month!;
				add('Database', `Storage (gp3${w.dbHa ? ', Multi-AZ' : ''})`, `${fmt(w.dbGb)} GB × ${fmt(months)} month × ${rate(gb)}/GB-month`, w.dbGb * months * gb);
			}
		}

		// Cache.
		if (w.cache !== 'none') {
			const p = r.elasticache[w.cache]?.[w.cacheType];
			const label = w.cache === 'valkey' ? 'ElastiCache for Valkey' : 'ElastiCache for Redis OSS';
			if (p === undefined) throw new Unavailable(`${label} doesn’t offer ${w.cacheType} in this Region.`);
			add('Cache', `${label} ${w.cacheType}`, `${plural(w.cacheNodes, 'node')} × ${fmt(H)} h × ${rate(p)}/h`, w.cacheNodes * H * p);
		}

		// Networking.
		const isEcs = platform === 'ecs-fargate' || platform === 'ecs-ec2';
		const sharedCount = isEcs && w.gatewaySharedServices && w.gatewaySharedServices > 1 ? Math.min(25, w.gatewaySharedServices) : 1;
		const effectiveAlbs = albs / sharedCount;

		if (effectiveAlbs > 0) {
			const label = sharedCount > 1 ? `Application Load Balancer (ECS Gateway shared: 1/${sharedCount})` : 'Application Load Balancer';
			add('Networking', label, `${plural(effectiveAlbs, 'load balancer')} × ${fmt(H)} h × ${rate(r.alb.hour)}/h`, effectiveAlbs * H * r.alb.hour);
			if (w.lcu > 0) add('Networking', 'Load balancer capacity units', `${fmt(w.lcu * effectiveAlbs)} LCU × ${fmt(H)} h × ${rate(r.alb.lcu_hour)}/LCU-h`, w.lcu * effectiveAlbs * H * r.alb.lcu_hour);
			if (sharedCount > 1) notes.push(`Amazon ECS Gateway shares 1 Application Load Balancer across ${sharedCount} services via host-based routing.`);
		}
		if (platform === 'rosa' && w.alb) notes.push('ROSA creates its own load balancer for its ingress routers; the load balancer lines approximate it.');
		if (w.nat) {
			add('Networking', 'NAT gateways', `${plural(w.azs, 'gateway')} × ${fmt(H)} h × ${rate(r.nat.hour)}/h`, w.azs * H * r.nat.hour);
			if (w.natGb > 0) add('Networking', 'NAT data processing', `${fmt(w.natGb)} GB × ${rate(r.nat.gb)}/GB`, w.natGb * r.nat.gb);
		}
		const ips = effectiveAlbs * w.azs + (w.nat ? w.azs : 0);
		if (ips > 0) add('Networking', 'Public IPv4 addresses', `${plural(ips, 'address')} × ${fmt(H)} h × ${rate(r.ipv4_hour)}/h`, ips * H * r.ipv4_hour);
		if (w.outGb > 0) {
			const freeGb = w.freeOutGb ? Math.min(w.outGb, 100) : 0;
			let left = w.outGb - freeGb;
			let cost = 0;
			const t = r.data_transfer.out_tiers;
			const parts: string[] = [];
			for (let k = 0; k < t.length && left > 0; k++) {
				const size = k + 1 < t.length ? t[k + 1][0] - t[k][0] : Infinity;
				const tierSize = k === 0 ? Math.max(0, size - freeGb) : size;
				const gb = Math.min(left, tierSize);
				if (gb > 0) {
					cost += gb * t[k][1];
					parts.push(`${fmt(gb)} GB × ${rate(t[k][1])}/GB`);
					left -= gb;
				}
			}
			if (freeGb > 0) {
				add('Networking', 'Free data transfer out (up to 100 GB/month)', `${fmt(freeGb)} GB × $0/GB`, 0);
			}
			add(
				'Networking',
				'Data out to the internet',
				parts.length ? parts.join(' + ') : `0 GB (covered by the ${fmt(freeGb)} GB free allowance)`,
				cost,
			);
		}
		if (w.azGb > 0) add('Networking', 'Traffic between Availability Zones', `${fmt(w.azGb)} GB × 2 directions × ${rate(r.data_transfer.inter_az_gb)}/GB`, w.azGb * 2 * r.data_transfer.inter_az_gb);

		// Operations.
		if (w.logIn > 0) add('Operations', 'CloudWatch Logs ingestion', `${fmt(w.logIn)} GB × ${rate(r.logs.ingest_gb)}/GB`, w.logIn * r.logs.ingest_gb);
		if (w.logStore > 0) add('Operations', 'CloudWatch Logs storage', `${fmt(w.logStore)} GB × ${rate(r.logs.storage_gb_month)}/GB-month`, w.logStore * r.logs.storage_gb_month);
		if (w.ecrGb > 0) add('Operations', 'ECR image storage', `${fmt(w.ecrGb)} GB × ${rate(r.ecr_gb_month)}/GB-month`, w.ecrGb * r.ecr_gb_month);
	} catch (e) {
		if (e instanceof Unavailable) return { lines: [], notes: [], unavailable: e.message };
		throw e;
	}
	return { lines, notes };
}

export const total = (r: Result) => r.lines.reduce((s, l) => s + l.usd, 0);
export const byGroup = (r: Result, g: Group) => r.lines.filter((l) => l.group === g).reduce((s, l) => s + l.usd, 0);

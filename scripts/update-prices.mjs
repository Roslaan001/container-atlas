#!/usr/bin/env node
// Writes content/pricing/prices.json: the AWS on-demand prices the cost estimator (/pricing/) uses, for
// every Region in the AWS Price List that runs Amazon ECS.
//
//   node scripts/update-prices.mjs                 # every Region; needs the AWS CLI with any credentials
//   PRICES_OUT=/tmp/p.json node scripts/update-prices.mjs eu-north-1   # just these Regions, for testing
//
// Sources, all official AWS price data:
// - AWS Price List bulk files (public, no credentials) for Fargate, Lambda, EKS, Elastic Load Balancing,
//   ElastiCache, ECR, CloudWatch Logs, public IPv4 addresses and data transfer.
// - The AWS Price List Query API (`aws pricing get-products`, read-only, free) for EC2 (instances, EBS and
//   NAT gateways) and RDS, because their bulk files are hundreds of megabytes per Region.
// ROSA's service fees aren't in the Price List; they're kept in ROSA_FEES below, from the ROSA
// pricing page, with the date they were checked.
//
// A price that a Region doesn't offer (an instance type, EKS Auto Mode, a database class) is left out,
// and the estimator says so. Run this when prices may have changed, check the diff, and commit the result.
// The site never fetches prices at build time, so a build can't silently change an estimate.
import { execFile } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
import { pathToFileURL } from 'node:url';
const OUT = process.env.PRICES_OUT ? pathToFileURL(process.env.PRICES_OUT) : new URL('../content/pricing/prices.json', import.meta.url);
const BULK = 'https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws';

// Instance types offered for node-based platforms (ECS on EC2, EKS, Elastic Beanstalk, ROSA).
const INSTANCE_TYPES = [
	't3.medium', 't3.large', 't4g.medium', 't4g.large',
	'm5.large', 'm5.xlarge', 'm6i.large', 'm6i.xlarge', 'm6g.large', 'm6g.xlarge',
	'm7i.large', 'm7i.xlarge', 'm7g.large', 'm7g.xlarge', 'm8g.large', 'm8g.xlarge',
	'c6i.large', 'c7i.large', 'c7g.large', 'r6i.large', 'r7i.large', 'r7g.large',
];
const DB_CLASSES = [
	'db.t4g.micro', 'db.t4g.small', 'db.t4g.medium', 'db.t4g.large',
	'db.m6g.large', 'db.m7g.large', 'db.m7g.xlarge', 'db.r6g.large', 'db.r7g.large', 'db.r7g.xlarge',
];
const DB_ENGINES = { postgres: 'PostgreSQL', mysql: 'MySQL', 'aurora-postgresql': 'Aurora PostgreSQL', 'aurora-mysql': 'Aurora MySQL' };
const CACHE_TYPES = ['cache.t4g.micro', 'cache.t4g.small', 'cache.t4g.medium', 'cache.m6g.large', 'cache.m7g.large', 'cache.r6g.large', 'cache.r7g.large'];
const CACHE_ENGINES = { valkey: 'Valkey', redis: 'Redis' };

// From https://aws.amazon.com/rosa/pricing/ (ROSA with hosted control planes) and
// https://docs.aws.amazon.com/general/latest/gr/rosa.html (supported Regions). Not in the Price List.
const ROSA_FEES = {
	checked_on: '2026-11-20',
	source: 'https://aws.amazon.com/rosa/pricing/',
	cluster_per_hour: 0.25,
	worker_per_4_vcpu_hour: 0.171,
	min_workers: 2,
	regions_checked_on: '2026-12-14',
	regions_source: 'https://docs.aws.amazon.com/general/latest/gr/rosa.html',
	regions: [
		'af-south-1',
		'ap-east-1',
		'ap-northeast-1',
		'ap-northeast-2',
		'ap-northeast-3',
		'ap-south-1',
		'ap-south-2',
		'ap-southeast-1',
		'ap-southeast-2',
		'ap-southeast-3',
		'ap-southeast-4',
		'ap-southeast-6',
		'ca-central-1',
		'eu-central-1',
		'eu-central-2',
		'eu-north-1',
		'eu-south-1',
		'eu-south-2',
		'eu-west-1',
		'eu-west-2',
		'eu-west-3',
		'me-central-1',
		'me-south-1',
		'sa-east-1',
		'us-east-1',
		'us-east-2',
		'us-west-2',
	],
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function retry(what, fn, tries = 5) {
	for (let i = 1; ; i++) {
		try {
			return await fn();
		} catch (e) {
			if (i >= tries) throw new Error(`${what}: ${e.message}`);
			await sleep(1000 * 2 ** i);
		}
	}
}

/** Rows of { a: attributes, unit, begin, usd } from one Region's bulk price file. */
async function bulk(service, region) {
	const data = await retry(`${service} ${region}`, async () => {
		const res = await fetch(`${BULK}/${service}/current/${region}/index.json`);
		if (res.status === 404) return null;
		if (!res.ok) throw new Error(`HTTP ${res.status}`);
		return res.json();
	});
	const rows = [];
	rows.region = region;
	if (!data) return rows;
	for (const [sku, product] of Object.entries(data.products)) {
		for (const term of Object.values(data.terms?.OnDemand?.[sku] ?? {})) {
			for (const d of Object.values(term.priceDimensions)) {
				rows.push({ a: product.attributes, unit: d.unit, begin: Number(d.beginRange ?? 0), usd: Number(d.pricePerUnit.USD) });
			}
		}
	}
	return rows;
}

/** The same row shape from the Price List Query API. */
async function query(service, region, filters) {
	const json = JSON.stringify([
		{ Type: 'TERM_MATCH', Field: 'regionCode', Value: region },
		...Object.entries(filters).map(([Field, v]) =>
			Array.isArray(v) ? { Type: 'ANY_OF', Field, Value: v.join(',') } : { Type: 'TERM_MATCH', Field, Value: v },
		),
	]);
	const rows = [];
	rows.region = region;
	let token;
	do {
		const args = ['pricing', 'get-products', '--region', 'us-east-1', '--service-code', service, '--output', 'json', '--filters', json];
		if (token) args.push('--next-token', token);
		const { stdout } = await retry(`${service} query ${region}`, () => run('aws', args, { maxBuffer: 100 * 1024 * 1024 }));
		const page = JSON.parse(stdout);
		for (const s of page.PriceList) {
			const p = JSON.parse(s);
			for (const term of Object.values(p.terms.OnDemand ?? {})) {
				for (const d of Object.values(term.priceDimensions)) {
					rows.push({ a: p.product.attributes, unit: d.unit, begin: Number(d.beginRange ?? 0), usd: Number(d.pricePerUnit.USD) });
				}
			}
		}
		token = page.NextToken;
	} while (token);
	return rows;
}

// Usage types carry a Region prefix (EUN1-, USE1-, EU- …); us-east-1 often has none.
const inRegion = (rows, a) => (a.regionCode ?? a.fromRegionCode) === rows.region;
// Each Region's prefix is learnt from its Fargate usage type (see region()); us-east-1 also uses none.
const PREFIXES = {};
const usageIs = (ut, suffix, region) => (PREFIXES[region] ?? []).some((p) => ut === p + suffix);

/** Every row for a usage type in this Region, first pricing tier only unless `tiers`. */
function match(rows, suffix, where = {}, tiers = false) {
	return rows.filter(
		(r) =>
			inRegion(rows, r.a) &&
			usageIs(r.a.usagetype ?? '', suffix, rows.region) &&
			(tiers || r.begin === 0) &&
			Object.entries(where).every(([k, v]) => r.a[k] === v),
	);
}

/** The single on-demand price for a usage type, or null if the Region doesn't offer it. Throws if ambiguous. */
function price(rows, suffix, where = {}, label = suffix) {
	const values = [...new Set(match(rows, suffix, where).map((h) => h.usd))];
	if (values.length > 1) throw new Error(`${label} ${rows.region}: expected one price, found ${JSON.stringify(values)}`);
	return values.length ? values[0] : null;
}

/** A tiered price as [[from_gb, usd_per_gb], …]. */
function tiers(rows, suffix, where = {}) {
	const t = new Map();
	for (const r of match(rows, suffix, where, true)) t.set(r.begin, r.usd);
	return [...t.entries()].sort((a, b) => a[0] - b[0]);
}

const need = (v, label) => {
	if (v === null || v === undefined) throw new Error(`missing ${label}`);
	return v;
};
const prune = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

async function ec2Instances(region, eks) {
	const rows = await query('AmazonEC2', region, {
		instanceType: INSTANCE_TYPES,
		operatingSystem: 'Linux',
		tenancy: 'Shared',
		preInstalledSw: 'NA',
		capacitystatus: 'Used',
		licenseModel: 'No License required',
	});
	const instances = {};
	for (const type of INSTANCE_TYPES) {
		const hits = rows.filter((r) => r.a.instanceType === type);
		if (!hits.length) continue;
		const prices = [...new Set(hits.map((h) => h.usd))];
		if (prices.length !== 1) throw new Error(`EC2 ${type} ${region}: expected one price, found ${prices}`);
		const a = hits[0].a;
		instances[type] = prune({
			usd_per_hour: prices[0],
			vcpu: Number(a.vcpu),
			memory_gib: Number(String(a.memory).replace(/[^\d.]/g, '')),
			arm: /graviton|aws/i.test(a.physicalProcessor ?? ''),
			eks_auto_mode_fee_per_hour: price(eks, `EKS-Auto:${type}-management-hours`, {}, `EKS Auto Mode fee ${type}`),
		});
	}
	return instances;
}

async function rds(region) {
	const inst = await query('AmazonRDS', region, {
		instanceType: DB_CLASSES,
		databaseEngine: Object.values(DB_ENGINES),
	});
	const engines = {};
	for (const [id, name] of Object.entries(DB_ENGINES)) {
		const classes = {};
		for (const cls of DB_CLASSES) {
			const pick = (suffix, deployment) => {
				const v = [
					...new Set(
						inst
							.filter((r) => r.a.instanceType === cls && r.a.databaseEngine === name && r.a.deploymentOption === deployment)
							// The class comes from instanceType: usage types abbreviate it (db.m7g.xl).
							.filter((r) => (PREFIXES[region] ?? []).some((p) => (r.a.usagetype ?? '').startsWith(`${p}${suffix}:`)) && r.begin === 0)
							.map((r) => r.usd),
					),
				];
				if (v.length > 1) throw new Error(`RDS ${name} ${cls} ${deployment} ${region}: found ${v}`);
				return v[0] ?? null;
			};
			const single = pick('InstanceUsage', 'Single-AZ');
			if (single === null) continue;
			// Aurora has no Multi-AZ instance rate: high availability is a second instance (a replica).
			classes[cls] = prune({ single_az_hour: single, multi_az_hour: name.startsWith('Aurora') ? null : pick('Multi-AZUsage', 'Multi-AZ') });
		}
		engines[id] = classes;
	}
	const gp3 = await query('AmazonRDS', region, { volumeType: 'General Purpose-GP3' });
	const aurora = await query('AmazonRDS', region, { databaseEngine: 'Aurora PostgreSQL' });
	return {
		engines,
		gp3_gb_month: price(gp3, 'RDS:GP3-Storage', {}, 'RDS gp3 storage'),
		gp3_multi_az_gb_month: price(gp3, 'RDS:Multi-AZ-GP3-Storage', {}, 'RDS Multi-AZ gp3 storage'),
		aurora_gb_month: price(aurora, 'Aurora:StorageUsage', {}, 'Aurora storage'),
		aurora_per_million_io: (() => {
			const p = price(aurora, 'Aurora:StorageIOUsage', {}, 'Aurora I/O');
			return p === null ? null : Number((p * 1e6).toPrecision(6));
		})(),
	};
}

function elasticache(rows) {
	const out = {};
	for (const [id, name] of Object.entries(CACHE_ENGINES)) {
		const nodes = {};
		for (const t of CACHE_TYPES) {
			const p = price(rows, `NodeUsage:${t}`, { cacheEngine: name }, `ElastiCache ${name} ${t}`);
			if (p !== null) nodes[t] = p;
		}
		out[id] = nodes;
	}
	return out;
}

async function region(code) {
	const [ecs, lambda, eks, elb, cache, ecr, cw, vpc, dt] = await Promise.all(
		['AmazonECS', 'AWSLambda', 'AmazonEKS', 'AWSELB', 'AmazonElastiCache', 'AmazonECR', 'AmazonCloudWatch', 'AmazonVPC', 'AWSDataTransfer'].map(
			(s) => bulk(s, code),
		),
	);
	const name = ecs.find((r) => inRegion(ecs, r.a) && r.a.location)?.a.location;
	const fargate = ecs.find((r) => inRegion(ecs, r.a) && /^([A-Z0-9]+-)?Fargate-GB-Hours$/.test(r.a.usagetype ?? ''));
	const prefix = need(fargate, `${code} usage type prefix`).a.usagetype.replace('Fargate-GB-Hours', '');
	PREFIXES[code] = code === 'us-east-1' ? ['', 'USE1-'] : [prefix];
	const nat = await query('AmazonEC2', code, { productFamily: 'NAT Gateway' });
	const ebs = await query('AmazonEC2', code, { volumeApiName: 'gp3' });
	const fargateArm = price(ecs, 'Fargate-ARM-vCPU-Hours:perCPU');
	return {
		name: need(name, `${code} name`),
		fargate: prune({
			x86: { vcpu_hour: need(price(ecs, 'Fargate-vCPU-Hours:perCPU'), 'Fargate vCPU'), gb_hour: need(price(ecs, 'Fargate-GB-Hours'), 'Fargate GB') },
			arm: fargateArm === null ? null : { vcpu_hour: fargateArm, gb_hour: need(price(ecs, 'Fargate-ARM-GB-Hours'), 'Fargate Arm GB') },
		}),
		lambda: prune({
			x86: { gb_second: need(price(lambda, 'Lambda-GB-Second'), 'Lambda GB-s'), request: need(price(lambda, 'Request'), 'Lambda requests') },
			arm: price(lambda, 'Lambda-GB-Second-ARM') === null ? null : { gb_second: price(lambda, 'Lambda-GB-Second-ARM'), request: price(lambda, 'Request-ARM') },
		}),
		eks: prune({
			cluster_hour: price(eks, 'AmazonEKS-Hours:perCluster'),
			extended_support_cluster_hour: price(eks, 'AmazonEKS-Hours:extendedSupport'),
			fargate_vcpu_hour: price(eks, 'Fargate-vCPU-Hours:perCPU'),
			fargate_gb_hour: price(eks, 'Fargate-GB-Hours'),
		}),
		alb: {
			hour: need(price(elb, 'LoadBalancerUsage', { operation: 'LoadBalancing:Application' }), 'ALB hour'),
			lcu_hour: need(price(elb, 'LCUUsage', { operation: 'LoadBalancing:Application' }), 'ALB LCU'),
		},
		nat: { hour: need(price(nat, 'NatGateway-Hours', { operation: 'NatGateway' }), 'NAT hour'), gb: need(price(nat, 'NatGateway-Bytes', { operation: 'NatGateway' }), 'NAT GB') },
		ipv4_hour: need(price(vpc, 'PublicIPv4:InUseAddress'), 'public IPv4'),
		ebs_gp3_gb_month: need(price(ebs, 'EBS:VolumeUsage.gp3'), 'EBS gp3'),
		data_transfer: {
			out_tiers: tiers(dt, 'DataTransfer-Out-Bytes', { toLocation: 'External' }),
			inter_az_gb: need(price(dt, 'DataTransfer-Regional-Bytes'), 'inter-AZ transfer'),
		},
		logs: {
			ingest_gb: need(price(cw, 'DataProcessing-Bytes', { operation: 'PutLogEvents' }), 'log ingestion'),
			storage_gb_month: need(price(cw, 'TimedStorage-ByteHrs'), 'log storage'),
		},
		ecr_gb_month: need(price(ecr, 'TimedStorage-ByteHrs'), 'ECR storage'),
		instances: await ec2Instances(code, eks),
		rds: await rds(code),
		elasticache: elasticache(cache),
	};
}

// Every Region with an Amazon ECS price file. GovCloud is left out: it needs a separate account.
const index = await retry('region index', async () => (await fetch(`${BULK}/AmazonECS/current/region_index.json`)).json());
const all = Object.keys(index.regions).filter((r) => !r.startsWith('us-gov-')).sort();
const wanted = process.argv.slice(2).length ? process.argv.slice(2) : all;

const regions = {};
const failed = [];
const queue = [...wanted];
await Promise.all(
	Array.from({ length: 4 }, async () => {
		for (let code; (code = queue.shift()); ) {
			try {
				regions[code] = await region(code);
				console.log(`${code} ok (${Object.keys(regions[code].instances).length} instance types)`);
			} catch (e) {
				failed.push(code);
				console.error(`${code} FAILED: ${e.message}`);
			}
		}
	}),
);
if (failed.length) {
	console.error(`Not written: ${failed.join(', ')} failed. Fix and rerun.`);
	process.exit(1);
}

const sorted = Object.fromEntries(Object.keys(regions).sort().map((k) => [k, regions[k]]));
await mkdir(new URL('.', OUT), { recursive: true });
await writeFile(
	OUT,
	JSON.stringify(
		{
			priced_on: new Date().toISOString().slice(0, 10),
			currency: 'USD',
			sources: {
				bulk: `${BULK}/{service}/current/{region}/index.json`,
				query: 'AWS Price List Query API: aws pricing get-products, for AmazonEC2 (Linux, shared tenancy, on-demand) and AmazonRDS',
				rosa: ROSA_FEES.source,
			},
			rosa: ROSA_FEES,
			regions: sorted,
		},
		null,
		'\t',
	) + '\n',
);
console.log(`wrote ${OUT.pathname} (${Object.keys(sorted).length} Regions)`);

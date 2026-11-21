#!/usr/bin/env node
// Writes content/pricing/prices.json: the AWS on-demand prices the cost estimator (/pricing/) uses.
//
//   node scripts/update-prices.mjs          # needs the AWS CLI with any credentials (for EC2 prices)
//
// Sources, all official AWS price data:
// - AWS Price List bulk files (public, no credentials) for Fargate, Lambda, EKS and Elastic Load Balancing.
// - The AWS Price List Query API (`aws pricing get-products`, read-only, free) for EC2 instance prices,
//   because the EC2 bulk file is over 300 MB per Region.
// ROSA's service fees aren't in the Price List; they're kept in ROSA_FEES below, from the ROSA
// pricing page, with the date they were checked.
//
// Run it when prices may have changed, check the diff, and commit the result. The site never fetches
// prices at build time, so a build can't silently change an estimate.
import { execFile } from 'node:child_process';
import { writeFile, mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';

const run = promisify(execFile);
const OUT = new URL('../content/pricing/prices.json', import.meta.url);
const BULK = 'https://pricing.us-east-1.amazonaws.com/offers/v1.0/aws';

export const REGIONS = {
	'us-east-1': 'US East (N. Virginia)',
	'us-west-2': 'US West (Oregon)',
	'eu-west-1': 'Europe (Ireland)',
	'eu-west-2': 'Europe (London)',
	'eu-central-1': 'Europe (Frankfurt)',
	'ap-southeast-1': 'Asia Pacific (Singapore)',
};

// Instance types offered for node-based services (EKS Auto Mode, Elastic Beanstalk, ROSA).
const INSTANCE_TYPES = [
	't3.medium',
	't3.large',
	'm5.large',
	'm5.xlarge',
	'm6i.large',
	'm6i.xlarge',
	'm7i.large',
	'm7i.xlarge',
	'm7g.large',
	'm7g.xlarge',
	'c7i.large',
	'c7g.large',
	'r7i.large',
];

// From https://aws.amazon.com/rosa/pricing/ (ROSA with hosted control planes). Not in the Price List.
const ROSA_FEES = {
	checked_on: '2026-11-20',
	source: 'https://aws.amazon.com/rosa/pricing/',
	cluster_per_hour: 0.25,
	worker_per_4_vcpu_hour: 0.171,
	min_workers: 2,
};

// Usage types carry a Region prefix. us-east-1 mostly has none (some items use USE1-), and the oldest
// Regions use short forms such as EU- for eu-west-1.
const PREFIXES = {
	'us-east-1': ['', 'USE1-'],
	'us-west-2': ['USW2-'],
	'eu-west-1': ['EU-'],
	'eu-west-2': ['EUW2-'],
	'eu-central-1': ['EUC1-'],
	'ap-southeast-1': ['APS1-'],
};
const usage = (region, suffix) => {
	const names = PREFIXES[region].map((p) => p + suffix);
	return { test: (ut) => names.includes(ut) };
};

async function bulk(service, region) {
	const res = await fetch(`${BULK}/${service}/current/${region}/index.json`);
	if (!res.ok) throw new Error(`${service} ${region}: HTTP ${res.status}`);
	const data = await res.json();
	const rows = [];
	for (const [sku, product] of Object.entries(data.products)) {
		for (const term of Object.values(data.terms?.OnDemand?.[sku] ?? {})) {
			for (const d of Object.values(term.priceDimensions)) {
				rows.push({ a: product.attributes, unit: d.unit, begin: d.beginRange, usd: Number(d.pricePerUnit.USD) });
			}
		}
	}
	rows.region = region;
	return rows;
}

/** The single on-demand price matching a usage type (and optional attribute filters). */
function price(rows, suffix, where = {}, label = suffix) {
	const re = usage(rows.region, suffix);
	const hits = rows.filter(
		(r) =>
			re.test(r.a.usagetype ?? '') &&
			(r.begin === undefined || r.begin === '0') &&
			Object.entries(where).every(([k, v]) => r.a[k] === v),
	);
	const values = [...new Set(hits.map((h) => h.usd))];
	if (values.length !== 1) throw new Error(`${label}: expected one price, found ${JSON.stringify(values)}`);
	return values[0];
}

async function ec2(region, type) {
	const filters = {
		instanceType: type,
		regionCode: region,
		operatingSystem: 'Linux',
		tenancy: 'Shared',
		preInstalledSw: 'NA',
		capacitystatus: 'Used',
		licenseModel: 'No License required',
	};
	const args = ['pricing', 'get-products', '--region', 'us-east-1', '--service-code', 'AmazonEC2', '--output', 'json', '--filters'];
	for (const [k, v] of Object.entries(filters)) args.push(`Type=TERM_MATCH,Field=${k},Value=${v}`);
	const { stdout } = await run('aws', args, { maxBuffer: 50 * 1024 * 1024 });
	const products = JSON.parse(stdout).PriceList.map((p) => JSON.parse(p));
	const prices = new Set();
	let attrs;
	for (const p of products) {
		attrs = p.product.attributes;
		for (const term of Object.values(p.terms.OnDemand ?? {})) {
			for (const d of Object.values(term.priceDimensions)) prices.add(Number(d.pricePerUnit.USD));
		}
	}
	if (prices.size !== 1 || !attrs) throw new Error(`EC2 ${type} ${region}: expected one price, found ${[...prices]}`);
	return {
		usd_per_hour: [...prices][0],
		vcpu: Number(attrs.vcpu),
		memory_gib: Number(String(attrs.memory).replace(/[^\d.]/g, '')),
		arm: /graviton|aws/i.test(attrs.physicalProcessor ?? ''),
	};
}

const regions = {};
for (const region of Object.keys(REGIONS)) {
	process.stdout.write(`${region}… `);
	const [ecs, lambda, eks, elb] = await Promise.all(
		['AmazonECS', 'AWSLambda', 'AmazonEKS', 'AWSELB'].map((s) => bulk(s, region)),
	);
	const instances = {};
	for (const type of INSTANCE_TYPES) {
		const i = await ec2(region, type);
		i.eks_auto_mode_fee_per_hour = price(eks, `EKS-Auto:${type}-management-hours`, {}, `EKS Auto Mode fee ${type} ${region}`);
		instances[type] = i;
	}
	regions[region] = {
		name: REGIONS[region],
		fargate: {
			x86: { vcpu_hour: price(ecs, 'Fargate-vCPU-Hours:perCPU'), gb_hour: price(ecs, 'Fargate-GB-Hours') },
			arm: { vcpu_hour: price(ecs, 'Fargate-ARM-vCPU-Hours:perCPU'), gb_hour: price(ecs, 'Fargate-ARM-GB-Hours') },
		},
		lambda: {
			x86: { gb_second: price(lambda, 'Lambda-GB-Second'), request: price(lambda, 'Request') },
			arm: { gb_second: price(lambda, 'Lambda-GB-Second-ARM'), request: price(lambda, 'Request-ARM') },
		},
		eks: {
			cluster_hour: price(eks, 'AmazonEKS-Hours:perCluster'),
			extended_support_cluster_hour: price(eks, 'AmazonEKS-Hours:extendedSupport'),
		},
		alb: {
			hour: price(elb, 'LoadBalancerUsage', { operation: 'LoadBalancing:Application' }),
			lcu_hour: price(elb, 'LCUUsage', { operation: 'LoadBalancing:Application' }),
		},
		instances,
	};
	console.log('ok');
}

await mkdir(new URL('.', OUT), { recursive: true });
await writeFile(
	OUT,
	JSON.stringify(
		{
			priced_on: new Date().toISOString().slice(0, 10),
			currency: 'USD',
			sources: {
				bulk: `${BULK}/{AmazonECS,AWSLambda,AmazonEKS,AWSELB}/current/{region}/index.json`,
				ec2: 'AWS Price List Query API: aws pricing get-products --service-code AmazonEC2 (Linux, shared tenancy, on-demand)',
				rosa: ROSA_FEES.source,
			},
			rosa: ROSA_FEES,
			regions,
		},
		null,
		'\t',
	) + '\n',
);
console.log(`wrote ${OUT.pathname}`);

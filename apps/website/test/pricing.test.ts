// Unit tests for the Container Cost Estimator domain logic and arithmetic.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { ROOT } from './helpers.ts';
import {
	byGroup,
	estimate,
	fargateSize,
	PLATFORMS,
	PRESETS,
	total,
	usd,
	type Prices,
	type Workload,
} from '../src/pricing-calculator.ts';

const prices: Prices = JSON.parse(readFileSync(join(ROOT, 'content/pricing/prices.json'), 'utf8'));

const defaultWorkload: Workload = {
	tiers: [
		{ name: 'Web tier', copies: 2, vcpu: 0.5, mem: 1 },
		{ name: 'App tier', copies: 2, vcpu: 1, mem: 2 },
	],
	hours: 730,
	arch: 'x86',
	azs: 2,
	itype: 'm6i.xlarge',
	nodes: 2,
	requests: 1_000_000,
	duration: 200,
	db: 'postgres',
	dbClass: 'db.t4g.medium',
	dbHa: true,
	dbGb: 50,
	dbIo: 0,
	cache: 'valkey',
	cacheType: 'cache.t4g.micro',
	cacheNodes: 1,
	jobs: { count: 100, hours: 0.25, vcpu: 0.5, mem: 1 },
	alb: true,
	lcu: 1,
	nat: true,
	natGb: 50,
	outGb: 100,
	azGb: 20,
	logIn: 10,
	logStore: 30,
	ecrGb: 20,
};

describe('Fargate sizing math', () => {
	test('matches exact supported pairs', () => {
		const s = fargateSize(0.25, 0.5);
		assert.deepEqual(s, { vcpu: 0.25, mem: 0.5 });
	});

	test('rounds memory up to next allowable tier', () => {
		const s = fargateSize(0.25, 1.5);
		assert.deepEqual(s, { vcpu: 0.25, mem: 2 });
	});

	test('rounds CPU up to next tier when memory demands it', () => {
		const s = fargateSize(0.25, 3);
		assert.deepEqual(s, { vcpu: 0.5, mem: 3 });
	});

	test('returns null for allocations exceeding max vCPU or max memory', () => {
		assert.equal(fargateSize(32, 64), null);
		assert.equal(fargateSize(16, 200), null);
	});
});

describe('Platform-specific pricing calculations in us-east-1', () => {
	test('ECS on Fargate calculates compute and charges zero platform fees', () => {
		const res = estimate('ecs-fargate', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		const comp = byGroup(res, 'Compute');
		assert.ok(comp > 0, 'Compute charges should be positive');
		const plat = byGroup(res, 'Platform fees');
		assert.equal(plat, 0, 'ECS has no platform fees');
		assert.ok(res.notes.some((n) => n.includes('no extra charge for ECS')));
	});

	test('ECS on EC2 charges for EC2 instances and root disk with zero platform fees', () => {
		const res = estimate('ecs-ec2', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		assert.ok(res.lines.some((l) => l.item.includes('EC2 m6i.xlarge')));
		assert.ok(res.lines.some((l) => l.item.includes('Node disks')));
		assert.equal(byGroup(res, 'Platform fees'), 0);
	});

	test('EKS Auto Mode charges for EC2 compute, EKS cluster fee ($0.10/h), and Auto Mode management fee', () => {
		const res = estimate('eks-auto', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		const plat = byGroup(res, 'Platform fees');
		assert.ok(plat > 0, 'EKS Auto Mode has platform fees');
		assert.ok(res.lines.some((l) => l.item === 'EKS cluster'));
		assert.ok(res.lines.some((l) => l.item === 'EKS Auto Mode management'));
	});

	test('EKS Managed Node Groups charges EKS cluster fee and EC2 instance costs', () => {
		const res = estimate('eks-mng', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		assert.ok(res.lines.some((l) => l.item === 'EKS cluster'));
		assert.equal(res.lines.some((l) => l.item === 'EKS Auto Mode management'), false);
	});

	test('EKS on Fargate adds 0.25 GiB Kubernetes overhead per pod and charges cluster fee', () => {
		const res = estimate('eks-fargate', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		assert.ok(res.lines.some((l) => l.item === 'EKS cluster'));
		assert.ok(res.notes.some((n) => n.includes('256 MB to each pod for Kubernetes components')));
	});

	test('Elastic Beanstalk charges for dedicated instances per tier and separate ALBs', () => {
		const res = estimate('beanstalk', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		assert.equal(byGroup(res, 'Platform fees'), 0);
		// With 2 tiers (web and app) and ALB enabled, Beanstalk provisions 2 ALBs by default
		const albLine = res.lines.find((l) => l.item === 'Application Load Balancer');
		assert.ok(albLine?.how.includes('2 load balancers'));
	});

	test('ROSA with Hosted Control Planes charges cluster fee ($0.25/h) and worker node service fee', () => {
		const res = estimate('rosa', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		assert.ok(res.lines.some((l) => l.item === 'ROSA cluster fee'));
		assert.ok(res.lines.some((l) => l.item === 'ROSA worker fee'));
		assert.ok(res.notes.some((n) => n.includes('ROSA needs at least 2 worker nodes')));
		assert.equal(res.notes.some((n) => n.includes('ROSA isn’t offered in every AWS Region')), false);
	});

	test('ROSA is marked unavailable in Regions that do not offer ROSA with hosted control planes', () => {
		const res = estimate('rosa', 'us-west-1', defaultWorkload, prices);
		assert.ok(res.unavailable?.includes('isn’t offered in this Region'));
		assert.equal(res.lines.length, 0);
	});

	test('AWS Lambda charges for request volume and GB-seconds compute', () => {
		const res = estimate('lambda', 'us-east-1', defaultWorkload, prices);
		assert.equal(res.unavailable, undefined);
		assert.ok(res.lines.some((l) => l.item.includes('requests')));
		assert.ok(res.lines.some((l) => l.item.includes('compute')));
		assert.equal(byGroup(res, 'Platform fees'), 0);
	});
});

describe('Database, cache, networking, and operations components', () => {
	test('RDS for PostgreSQL single-AZ vs Multi-AZ calculation', () => {
		const single = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, dbHa: false }, prices);
		const multi = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, dbHa: true }, prices);
		const singleDb = byGroup(single, 'Database');
		const multiDb = byGroup(multi, 'Database');
		assert.ok(multiDb > singleDb, 'Multi-AZ database must cost more than single-AZ');
	});

	test('Aurora PostgreSQL calculates compute, shared storage, and I/O charges', () => {
		const res = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, db: 'aurora-postgresql', dbIo: 10 }, prices);
		assert.ok(res.lines.some((l) => l.item.includes('Aurora PostgreSQL')));
		assert.ok(res.lines.some((l) => l.item === 'Aurora storage'));
		assert.ok(res.lines.some((l) => l.item === 'Aurora I/O'));
	});

	test('ElastiCache Valkey calculates node hourly charges', () => {
		const res = estimate('ecs-fargate', 'us-east-1', defaultWorkload, prices);
		assert.ok(res.lines.some((l) => l.item.includes('ElastiCache for Valkey')));
	});

	test('Networking includes ALBs, LCUs, NAT Gateways, public IPv4, and data transfer', () => {
		const res = estimate('ecs-fargate', 'us-east-1', defaultWorkload, prices);
		assert.ok(res.lines.some((l) => l.item === 'Application Load Balancer'));
		assert.ok(res.lines.some((l) => l.item === 'Load balancer capacity units'));
		assert.ok(res.lines.some((l) => l.item === 'NAT gateways'));
		assert.ok(res.lines.some((l) => l.item === 'Public IPv4 addresses'));
		assert.ok(res.lines.some((l) => l.item === 'Data out to the internet'));
		assert.ok(res.lines.some((l) => l.item === 'Traffic between Availability Zones'));
		assert.equal(res.lines.some((l) => l.item.startsWith('Free data transfer out')), false);
	});

	test('Free 100 GB data transfer out option zeroes 100 GB and subtracts 100 GB from larger traffic', () => {
		const exact = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, outGb: 100, freeOutGb: true }, prices);
		const freeLine = exact.lines.find((l) => l.item === 'Free data transfer out (up to 100 GB/month)');
		const outLine = exact.lines.find((l) => l.item === 'Data out to the internet');
		assert.ok(freeLine, 'Should include the free allowance line');
		assert.equal(freeLine.usd, 0);
		assert.ok(freeLine.how.includes('100 GB'));
		assert.ok(outLine);
		assert.equal(outLine.usd, 0);
		assert.equal(usd(outLine.usd), 'US$0.00');

		const over = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, outGb: 250, freeOutGb: true }, prices);
		const overOut = over.lines.find((l) => l.item === 'Data out to the internet')!;
		const base150 = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, outGb: 150, freeOutGb: false }, prices);
		const base150Out = base150.lines.find((l) => l.item === 'Data out to the internet')!;
		assert.equal(overOut.usd, base150Out.usd);
		assert.ok(overOut.how.includes('150 GB'));
	});

	test('ECS Gateway shared ALB divides load balancer costs across microservices', () => {
		const dedicated = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, gatewaySharedServices: 1 }, prices);
		const shared = estimate('ecs-fargate', 'us-east-1', { ...defaultWorkload, gatewaySharedServices: 10 }, prices);

		const dedicatedAlb = dedicated.lines.find((l) => l.item === 'Application Load Balancer')!.usd;
		const sharedAlbLine = shared.lines.find((l) => l.item.includes('ECS Gateway shared: 1/10'))!;
		assert.ok(sharedAlbLine, 'Should have ECS Gateway shared line');
		assert.equal(Math.round(sharedAlbLine.usd * 10), Math.round(dedicatedAlb), 'Shared ALB cost should be 1/10 of dedicated');
		assert.ok(shared.notes.some((n) => n.includes('shares 1 Application Load Balancer across 10 services')));
	});

	test('Operations includes CloudWatch logs ingestion/storage and ECR storage', () => {
		const res = estimate('ecs-fargate', 'us-east-1', defaultWorkload, prices);
		assert.ok(res.lines.some((l) => l.item === 'CloudWatch Logs ingestion'));
		assert.ok(res.lines.some((l) => l.item === 'CloudWatch Logs storage'));
		assert.ok(res.lines.some((l) => l.item === 'ECR image storage'));
	});
});

describe('Error handling and edge cases', () => {
	test('returns unavailable for nonexistent region', () => {
		const res = estimate('ecs-fargate', 'non-existent-region', defaultWorkload, prices);
		assert.ok(res.unavailable?.includes('not found'));
	});

	test('returns unavailable for unsupported instance type', () => {
		const res = estimate('ecs-ec2', 'us-east-1', { ...defaultWorkload, itype: 'nonexistent.instance' }, prices);
		assert.ok(res.unavailable?.includes('isn’t offered in this Region'));
	});

	test('PRESETS contains all standard application presets', () => {
		assert.ok(PRESETS['three-tier']);
		assert.ok(PRESETS['web-db']);
		assert.ok(PRESETS['single']);
		assert.ok(PRESETS['jobs']);
	});

	test('total and usd helpers format currency correctly', () => {
		assert.equal(usd(0), 'US$0.00');
		assert.equal(usd(0.005), 'under US$0.01');
		assert.equal(usd(12.34), 'US$12.34');
		assert.equal(usd(1234.56), 'US$1,234.56');

		const res = estimate('ecs-fargate', 'us-east-1', defaultWorkload, prices);
		const t = total(res);
		assert.ok(t > 0);
	});
});

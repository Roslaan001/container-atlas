// The AWS calls the broker makes, signed with aws4fetch (SigV4 on Web Crypto). The broker's IAM user
// can only assume the sandbox roles, invoke the cleanup function and read the budget
// (sandbox/infra/management.yaml).
import { AwsClient } from 'aws4fetch';

export interface Credentials {
	accessKeyId: string;
	secretAccessKey: string;
	sessionToken?: string;
	expiration?: string;
}

const xml = (body: string, tag: string) => body.match(new RegExp(`<${tag}>([^<]*)</${tag}>`))?.[1];

export function parseAssumeRole(body: string): Credentials {
	const accessKeyId = xml(body, 'AccessKeyId');
	const secretAccessKey = xml(body, 'SecretAccessKey');
	const sessionToken = xml(body, 'SessionToken');
	if (!accessKeyId || !secretAccessKey || !sessionToken) throw new Error('AssumeRole: no credentials in response');
	return { accessKeyId, secretAccessKey, sessionToken, expiration: xml(body, 'Expiration') };
}

export function awsError(body: string): string {
	return xml(body, 'Message') ?? xml(body, 'message') ?? body.slice(0, 200);
}

export function client(c: Credentials, extra: { service?: string; region?: string } = {}): AwsClient {
	return new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, sessionToken: c.sessionToken, ...extra });
}

export async function assumeRole(
	broker: Credentials,
	region: string,
	opts: { roleArn: string; sessionName: string; seconds: number; sourceIdentity?: string },
): Promise<Credentials> {
	const params = new URLSearchParams({
		Action: 'AssumeRole',
		Version: '2011-06-15',
		RoleArn: opts.roleArn,
		RoleSessionName: opts.sessionName,
		DurationSeconds: String(opts.seconds),
	});
	if (opts.sourceIdentity) params.set('SourceIdentity', opts.sourceIdentity);
	const res = await client(broker).fetch(`https://sts.${region}.amazonaws.com/`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: params.toString(),
	});
	const body = await res.text();
	if (!res.ok) throw new Error(`AssumeRole ${opts.roleArn}: ${awsError(body)}`);
	return parseAssumeRole(body);
}

/** A one-time AWS console sign-in link for temporary credentials (the federation endpoint). */
export async function consoleUrl(c: Credentials, destination: string, issuer: string): Promise<string> {
	const session = JSON.stringify({ sessionId: c.accessKeyId, sessionKey: c.secretAccessKey, sessionToken: c.sessionToken });
	const res = await fetch(`https://signin.aws.amazon.com/federation?Action=getSigninToken&Session=${encodeURIComponent(session)}`);
	if (!res.ok) throw new Error(`getSigninToken: HTTP ${res.status}`);
	const { SigninToken } = (await res.json()) as { SigninToken: string };
	return loginUrl(SigninToken, destination, issuer);
}

export function loginUrl(token: string, destination: string, issuer: string): string {
	const q = new URLSearchParams({ Action: 'login', Issuer: issuer, Destination: destination, SigninToken: token });
	return `https://signin.aws.amazon.com/federation?${q}`;
}

/** EC2 query API IpPermissions parameters for one HTTP rule from a single address. */
export function ipPermission(cidr: string, v6: boolean): Record<string, string> {
	return {
		'IpPermissions.1.IpProtocol': 'tcp',
		'IpPermissions.1.FromPort': '80',
		'IpPermissions.1.ToPort': '80',
		[v6 ? 'IpPermissions.1.Ipv6Ranges.1.CidrIpv6' : 'IpPermissions.1.IpRanges.1.CidrIp']: cidr,
		[v6 ? 'IpPermissions.1.Ipv6Ranges.1.Description' : 'IpPermissions.1.IpRanges.1.Description']: 'Sandbox learner',
	};
}

async function ec2(c: Credentials, region: string, params: Record<string, string>): Promise<string> {
	const res = await client(c).fetch(`https://ec2.${region}.amazonaws.com/`, {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ Version: '2016-11-15', ...params }).toString(),
	});
	const body = await res.text();
	if (!res.ok) throw Object.assign(new Error(`EC2 ${params.Action}: ${awsError(body)}`), { code: xml(body, 'Code') });
	return body;
}

/**
 * Let one address reach the public load balancer's security group, removing the previous one.
 * Uses the AtlasBroker role in the sandbox account, which may change only that group.
 */
export async function setLearnerIp(
	c: Credentials,
	region: string,
	next: { cidr: string; v6: boolean },
	previous: { cidr: string; v6: boolean } | null,
): Promise<void> {
	const groups = await ec2(c, region, {
		Action: 'DescribeSecurityGroups',
		'Filter.1.Name': 'group-name',
		'Filter.1.Value.1': 'atlas-alb-public',
	});
	const groupId = xml(groups, 'groupId');
	if (!groupId) throw new Error('atlas-alb-public security group not found');
	if (previous && previous.cidr !== next.cidr) {
		try {
			await ec2(c, region, { Action: 'RevokeSecurityGroupIngress', GroupId: groupId, ...ipPermission(previous.cidr, previous.v6) });
		} catch (e) {
			if ((e as { code?: string }).code !== 'InvalidPermission.NotFound') throw e;
		}
	}
	try {
		await ec2(c, region, { Action: 'AuthorizeSecurityGroupIngress', GroupId: groupId, ...ipPermission(next.cidr, next.v6) });
	} catch (e) {
		if ((e as { code?: string }).code !== 'InvalidPermission.Duplicate') throw e;
	}
}

/** Start the cleanup function without waiting for it; it reports back to /internal/cleanup-result. */
export async function invokeCleanup(broker: Credentials, region: string, fn: string, payload: object): Promise<void> {
	const res = await client(broker).fetch(`https://lambda.${region}.amazonaws.com/2015-03-31/functions/${fn}/invocations`, {
		method: 'POST',
		headers: { 'x-amz-invocation-type': 'Event', 'content-type': 'application/json' },
		body: JSON.stringify(payload),
	});
	if (res.status !== 202) throw new Error(`Invoke ${fn}: HTTP ${res.status} ${await res.text()}`);
}

export function parseBudget(body: { Budget?: { BudgetLimit?: { Amount?: string }; CalculatedSpend?: { ActualSpend?: { Amount?: string } } } }) {
	const limit = Number(body.Budget?.BudgetLimit?.Amount);
	const actual = Number(body.Budget?.CalculatedSpend?.ActualSpend?.Amount ?? 0);
	if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(actual)) throw new Error('Budget: unexpected response');
	return { actual, limit };
}

export async function readBudget(broker: Credentials, accountId: string, name: string) {
	const res = await client(broker, { service: 'budgets', region: 'us-east-1' }).fetch('https://budgets.amazonaws.com/', {
		method: 'POST',
		headers: { 'content-type': 'application/x-amz-json-1.1', 'x-amz-target': 'AWSBudgetServiceGateway.DescribeBudget' },
		body: JSON.stringify({ AccountId: accountId, BudgetName: name }),
	});
	if (!res.ok) throw new Error(`DescribeBudget: HTTP ${res.status} ${await res.text()}`);
	return parseBudget(await res.json());
}

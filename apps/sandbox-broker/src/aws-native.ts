import { BudgetsClient, DescribeBudgetCommand } from '@aws-sdk/client-budgets';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, BatchGetCommand, GetCommand, QueryCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { EC2Client, AuthorizeSecurityGroupIngressCommand, DescribeSecurityGroupsCommand, RevokeSecurityGroupIngressCommand } from '@aws-sdk/client-ec2';
import { InvokeCommand, LambdaClient } from '@aws-sdk/client-lambda';
import { AssumeRoleCommand, STSClient } from '@aws-sdk/client-sts';

export interface Credentials { accessKeyId: string; secretAccessKey: string; sessionToken?: string; expiration?: string }
export interface Lease {
	id: string; account_id: string; github_id: number; github_login: string;
	started_at: number; expires_at: number; ended_at?: number | null; end_reason?: string | null;
	client_ip?: string | null; account_status?: string; account_note?: string | null;
}

const region = process.env.SANDBOX_REGION ?? 'eu-west-2';
const prefix = process.env.DDB_TABLE_PREFIX ?? 'atlas-sandbox';
const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), { marshallOptions: { removeUndefinedValues: true } });
const accountsTable = `${prefix}-accounts`;
const leasesTable = `${prefix}-leases`;

const leaseKey = (id: string) => ({ pk: `LEASE#${id}`, sk: 'META' });
const lockKey = (id: number) => ({ pk: `LOCK#${id}`, sk: 'ACTIVE' });
const accountKey = (id: string) => ({ pk: `ACCOUNT#${id}`, sk: 'STATE' });

async function getAccount(id: string) {
	return (await ddb.send(new GetCommand({ TableName: accountsTable, Key: accountKey(id), ConsistentRead: true }))).Item;
}

export async function activeLease(githubId: number): Promise<Lease | null> {
	const lock = (await ddb.send(new GetCommand({ TableName: leasesTable, Key: lockKey(githubId), ConsistentRead: true }))).Item;
	if (!lock?.lease_id) return null;
	const lease = (await ddb.send(new GetCommand({ TableName: leasesTable, Key: leaseKey(lock.lease_id), ConsistentRead: true }))).Item as Lease | undefined;
	if (!lease || lease.ended_at) return null;
	const account = await getAccount(lease.account_id);
	return { ...lease, account_status: account?.status, account_note: account?.note };
}

export async function recentSessions(githubId: number, since: number) {
	const out = await ddb.send(new QueryCommand({
		TableName: leasesTable, IndexName: 'by-user-start',
		KeyConditionExpression: 'gsi1pk = :user and gsi1sk >= :since',
		FilterExpression: 'attribute_not_exists(end_reason) OR (end_reason <> :error AND end_reason <> :failed)',
		ExpressionAttributeValues: { ':user': `USER#${githubId}`, ':since': `START#${String(since).padStart(13, '0')}`, ':error': 'error', ':failed': 'provision-failed' },
		ProjectionExpression: 'started_at, ended_at, end_reason',
	}));
	return (out.Items ?? []).map((session) => ({ ...session, ended_at: session.ended_at ?? null }));
}

export async function sessionsToday(now: number, client: Pick<typeof ddb, 'send'> = ddb) {
	const date = new Date(now).toISOString().slice(0, 10);
	const keyMap = new Map<string, { pk: string; sk: string }>();
	let lastEvaluatedKey: Record<string, unknown> | undefined;
	do {
		const out = await client.send(new QueryCommand({
			TableName: leasesTable, IndexName: 'by-day-start',
			KeyConditionExpression: 'gsi2pk = :day',
			ExpressionAttributeValues: { ':day': `DAY#${date}` },
			ProjectionExpression: 'pk, sk',
			...(lastEvaluatedKey ? { ExclusiveStartKey: lastEvaluatedKey } : {}),
		}));
		for (const item of out.Items ?? []) {
			const pk = String(item.pk);
			const sk = String(item.sk);
			keyMap.set(`${pk}\0${sk}`, { pk, sk });
		}
		lastEvaluatedKey = out.LastEvaluatedKey;
	} while (lastEvaluatedKey);
	const keys = [...keyMap.values()];

	let count = 0;
	for (let i = 0; i < keys.length; i += 100) {
		let pendingKeys = keys.slice(i, i + 100);
		for (let attempt = 0; pendingKeys.length && attempt < 5; attempt++) {
			const out = await client.send(new BatchGetCommand({
				RequestItems: { [leasesTable]: { Keys: pendingKeys, ProjectionExpression: 'pk, end_reason', ConsistentRead: true } },
			}));
			count += (out.Responses?.[leasesTable] ?? []).filter((item) => countsTowardDailyCap(item.end_reason)).length;
			pendingKeys = (out.UnprocessedKeys?.[leasesTable]?.Keys ?? []) as typeof pendingKeys;
			if (pendingKeys.length) await new Promise((resolve) => setTimeout(resolve, 25 * (attempt + 1)));
		}
		if (pendingKeys.length) throw new Error('Could not read all of today’s sandbox session records.');
	}
	return count;
}

export function countsTowardDailyCap(endReason: unknown) {
	return endReason !== 'error' && endReason !== 'provision-failed';
}

export async function reserveLease(lease: Lease): Promise<boolean> {
	const available = await ddb.send(new QueryCommand({
		TableName: accountsTable, IndexName: 'by-status',
		KeyConditionExpression: 'gsi1pk = :status',
		ExpressionAttributeValues: { ':status': 'STATUS#available' },
		Limit: 20,
	}));
	for (const account of available.Items ?? []) {
		if (!account?.account_id) continue;
		const date = new Date(lease.started_at).toISOString().slice(0, 10);
		try {
			await ddb.send(new TransactWriteCommand({ TransactItems: [
				{ Update: { TableName: accountsTable, Key: accountKey(account.account_id), UpdateExpression: "SET #status = :leased, lease_id = :lease, #note = :preparing, updated_at = :now, gsi1pk = :gsi", ConditionExpression: '#status = :available', ExpressionAttributeNames: { '#status': 'status', '#note': 'note' }, ExpressionAttributeValues: { ':leased': 'leased', ':lease': lease.id, ':preparing': 'preparing', ':now': lease.started_at, ':gsi': 'STATUS#leased', ':available': 'available' } } },
				{ Put: { TableName: leasesTable, Item: { ...leaseKey(lease.id), id: lease.id, account_id: account.account_id, github_id: lease.github_id, github_login: lease.github_login, started_at: lease.started_at, expires_at: lease.expires_at, client_ip: lease.client_ip, gsi1pk: `USER#${lease.github_id}`, gsi1sk: `START#${String(lease.started_at).padStart(13, '0')}#${lease.id}`, gsi2pk: `DAY#${date}`, gsi2sk: `START#${String(lease.started_at).padStart(13, '0')}#${lease.id}`, gsi3pk: 'ACTIVE', gsi3sk: `EXPIRES#${String(lease.expires_at).padStart(13, '0')}#${lease.id}` }, ConditionExpression: 'attribute_not_exists(pk)' } },
				{ Put: { TableName: leasesTable, Item: { ...lockKey(lease.github_id), lease_id: lease.id, created_at: lease.started_at }, ConditionExpression: 'attribute_not_exists(pk)' } },
			] }));
			lease.account_id = account.account_id;
			return true;
		} catch (error) {
			const name = (error as Error).name;
			if (name === 'TransactionCanceledException' || name === 'ConditionalCheckFailedException') continue;
			throw error;
		}
	}
	return false;
}

export async function updateLease(id: string, values: Record<string, unknown>, condition?: string, names: Record<string, string> = {}, conditionValues: Record<string, unknown> = {}) {
	const entries = Object.entries(values).filter(([, value]) => value !== undefined);
	const namesMap: Record<string, string> = { ...names };
	const valuesMap: Record<string, unknown> = { ...conditionValues };
	const set = entries.map(([key, value], index) => { const nk = `#n${index}`; const vk = `:v${index}`; namesMap[nk] = key; valuesMap[vk] = value; return `${nk} = ${vk}`; });
	return ddb.send(new UpdateCommand({ TableName: leasesTable, Key: leaseKey(id), UpdateExpression: `SET ${set.join(', ')}`, ...(condition ? { ConditionExpression: condition } : {}), ...(Object.keys(namesMap).length ? { ExpressionAttributeNames: namesMap } : {}), ExpressionAttributeValues: valuesMap, ReturnValues: 'ALL_NEW' }));
}

export async function updateAccount(id: string, leaseId: string, status: string, note: string | null, now = Date.now()) {
	const setGsi = status === 'available' ? 'STATUS#available' : status === 'quarantined' ? 'STATUS#quarantined' : status === 'cleaning' ? 'STATUS#cleaning' : 'STATUS#leased';
	return ddb.send(new UpdateCommand({ TableName: accountsTable, Key: accountKey(id),
		UpdateExpression: 'SET #status = :status, #note = :note, updated_at = :now, gsi1pk = :gsi REMOVE lease_id',
		ConditionExpression: 'lease_id = :lease',
		ExpressionAttributeNames: { '#status': 'status', '#note': 'note' },
		ExpressionAttributeValues: { ':status': status, ':note': note, ':now': now, ':gsi': setGsi, ':lease': leaseId },
	}));
}

export async function expiredLeases(now: number): Promise<Lease[]> {
	const out = await ddb.send(new QueryCommand({ TableName: leasesTable, IndexName: 'by-expiry', KeyConditionExpression: 'gsi3pk = :active and gsi3sk <= :expiry', ExpressionAttributeValues: { ':active': 'ACTIVE', ':expiry': `EXPIRES#${String(now).padStart(13, '0')}~` } }));
	return (out.Items ?? []) as Lease[];
}

export async function quarantineStaleAccounts(now: number) {
	const out = await ddb.send(new QueryCommand({ TableName: accountsTable, IndexName: 'by-status', KeyConditionExpression: 'gsi1pk = :status and gsi1sk < :cutoff', ExpressionAttributeValues: { ':status': 'STATUS#cleaning', ':cutoff': String(now - 30 * 60_000).padStart(13, '0') }, ProjectionExpression: 'account_id, lease_id' }));
	for (const account of out.Items ?? []) {
		if (!account.account_id || !account.lease_id) continue;
		try { await updateAccount(account.account_id, account.lease_id, 'quarantined', 'Cleanup did not report back within 30 minutes', now); } catch { /* lease may have completed concurrently */ }
	}
}

export async function assumeRole(_ignored: Credentials | undefined, awsRegion: string, opts: { roleArn: string; sessionName: string; seconds: number; sourceIdentity?: string }): Promise<Credentials> {
	const result = await new STSClient({ region: awsRegion }).send(new AssumeRoleCommand({ RoleArn: opts.roleArn, RoleSessionName: opts.sessionName, DurationSeconds: opts.seconds, SourceIdentity: opts.sourceIdentity }));
	const c = result.Credentials;
	if (!c?.AccessKeyId || !c.SecretAccessKey || !c.SessionToken) throw new Error('AssumeRole: no credentials in response');
	return { accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretAccessKey, sessionToken: c.SessionToken, expiration: c.Expiration?.toISOString() };
}

export async function setLearnerIp(c: Credentials, awsRegion: string, next: { cidr: string; v6: boolean }, previous: { cidr: string; v6: boolean } | null) {
	const ec2 = new EC2Client({ region: awsRegion, credentials: { accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, sessionToken: c.sessionToken } });
	const groups = await ec2.send(new DescribeSecurityGroupsCommand({ Filters: [{ Name: 'group-name', Values: ['atlas-alb-public'] }] }));
	const groupId = groups.SecurityGroups?.[0]?.GroupId;
	if (!groupId) throw new Error('atlas-alb-public security group not found');
	const range = (ip: { cidr: string; v6: boolean }) => ip.v6 ? { Ipv6Ranges: [{ CidrIpv6: ip.cidr, Description: 'Sandbox learner' }] } : { IpRanges: [{ CidrIp: ip.cidr, Description: 'Sandbox learner' }] };
	if (previous && previous.cidr !== next.cidr) {
		try { await ec2.send(new RevokeSecurityGroupIngressCommand({ GroupId: groupId, IpPermissions: [{ IpProtocol: 'tcp', FromPort: 80, ToPort: 80, ...range(previous) }] })); }
		catch (error) { if ((error as { name?: string }).name !== 'InvalidPermission.NotFound') throw error; }
	}
	try { await ec2.send(new AuthorizeSecurityGroupIngressCommand({ GroupId: groupId, IpPermissions: [{ IpProtocol: 'tcp', FromPort: 80, ToPort: 80, ...range(next) }] })); }
	catch (error) { if ((error as { name?: string }).name !== 'InvalidPermission.Duplicate') throw error; }
}

export async function invokeCleanup(_ignored: Credentials | undefined, awsRegion: string, fn: string, payload: object) {
	await new LambdaClient({ region: awsRegion }).send(new InvokeCommand({ FunctionName: fn, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify(payload)) }));
}

export async function readBudget(accountId: string, name: string) {
	const out = await new BudgetsClient({ region: 'us-east-1' }).send(new DescribeBudgetCommand({ AccountId: accountId, BudgetName: name }));
	const limit = Number(out.Budget?.BudgetLimit?.Amount);
	const actual = Number(out.Budget?.CalculatedSpend?.ActualSpend?.Amount ?? 0);
	if (!Number.isFinite(limit) || limit <= 0 || !Number.isFinite(actual)) throw new Error('Budget: unexpected response');
	return { actual, limit };
}

export async function leaseById(id: string): Promise<Lease | null> {
	return ((await ddb.send(new GetCommand({ TableName: leasesTable, Key: leaseKey(id), ConsistentRead: true }))).Item as Lease | undefined) ?? null;
}

export async function updateAccountNote(id: string, leaseId: string, note: string | null, now: number) {
	await ddb.send(new UpdateCommand({ TableName: accountsTable, Key: accountKey(id), UpdateExpression: 'SET #note = :note, updated_at = :now', ConditionExpression: 'lease_id = :lease AND #status = :leased AND #note = :preparing', ExpressionAttributeNames: { '#note': 'note', '#status': 'status' }, ExpressionAttributeValues: { ':note': note, ':now': now, ':lease': leaseId, ':leased': 'leased', ':preparing': 'preparing' } }));
}

export async function registerAccount(id: string) {
	await ddb.send(new UpdateCommand({ TableName: accountsTable, Key: accountKey(id), UpdateExpression: 'SET account_id = :id, #status = :status, updated_at = :now, gsi1pk = :gsi, gsi1sk = :sort', ConditionExpression: 'attribute_not_exists(pk)', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':id': id, ':status': 'available', ':now': 0, ':gsi': 'STATUS#available', ':sort': `${String(0).padStart(13, '0')}#${id}` } }));
}

export async function finishLease(lease: Lease, reason: string, now: number) {
	await ddb.send(new TransactWriteCommand({ TransactItems: [
		{ Update: { TableName: leasesTable, Key: leaseKey(lease.id), UpdateExpression: 'SET ended_at = :now, end_reason = :reason REMOVE gsi3pk, gsi3sk', ConditionExpression: 'attribute_not_exists(ended_at)', ExpressionAttributeValues: { ':now': now, ':reason': reason } } },
		{ Update: { TableName: accountsTable, Key: accountKey(lease.account_id), UpdateExpression: 'SET #status = :cleaning, updated_at = :now, gsi1pk = :gsi, gsi1sk = :sort', ConditionExpression: 'lease_id = :lease', ExpressionAttributeNames: { '#status': 'status' }, ExpressionAttributeValues: { ':cleaning': 'cleaning', ':now': now, ':gsi': 'STATUS#cleaning', ':sort': `${String(now).padStart(13, '0')}#${lease.account_id}`, ':lease': lease.id } } },
		{ Delete: { TableName: leasesTable, Key: lockKey(lease.github_id), ConditionExpression: 'lease_id = :lease', ExpressionAttributeValues: { ':lease': lease.id } } },
	] }));
}

export async function setLeaseIp(id: string, ip: string) {
	await updateLease(id, { client_ip: ip });
}

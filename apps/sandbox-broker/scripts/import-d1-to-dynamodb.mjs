import { execFileSync } from 'node:child_process';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { BatchWriteCommand, DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

const database = process.env.D1_DATABASE_NAME ?? 'atlas-sandbox';
const region = process.env.SANDBOX_REGION ?? 'eu-west-1';
const prefix = process.env.DDB_TABLE_PREFIX ?? 'atlas-sandbox';

function exportRows(sql) {
	const output = execFileSync('npx', ['wrangler', 'd1', 'execute', database, '--remote', '--command', sql, '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] });
	const start = Math.min(...['[', '{'].map((token) => output.indexOf(token)).filter((index) => index >= 0));
	if (!Number.isFinite(start)) throw new Error('Wrangler did not return JSON results.');
	const value = JSON.parse(output.slice(start));
	if (Array.isArray(value)) return value.flatMap((part) => Array.isArray(part?.results) ? part.results : []);
	if (Array.isArray(value?.results)) return value.results;
	if (Array.isArray(value?.result)) return value.result.flatMap((part) => Array.isArray(part?.results) ? part.results : []);
	throw new Error('Unexpected Wrangler result shape.');
}

function pad(value) { return String(value).padStart(13, '0'); }
function day(timestamp) { return new Date(timestamp).toISOString().slice(0, 10); }

async function writeItems(table, items) {
	const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region }), { marshallOptions: { removeUndefinedValues: true } });
	for (let offset = 0; offset < items.length; offset += 25) {
		let pending = items.slice(offset, offset + 25).map((Item) => ({ PutRequest: { Item } }));
		for (let attempt = 0; pending.length && attempt < 8; attempt++) {
			const result = await client.send(new BatchWriteCommand({ RequestItems: { [table]: pending } }));
			pending = result.UnprocessedItems?.[table] ?? [];
			if (pending.length) await new Promise((resolve) => setTimeout(resolve, Math.min(2000, 100 * 2 ** attempt)));
		}
		if (pending.length) throw new Error(`DynamoDB kept throttling table ${table}; rerun the paused migration to finish.`);
	}
}

const accounts = exportRows('SELECT * FROM accounts ORDER BY id');
const leases = exportRows('SELECT * FROM leases ORDER BY started_at, id');
if (leases.some((lease) => lease.ended_at === null) || accounts.some((account) => ['leased', 'cleaning'].includes(account.status))) {
	throw new Error('D1 still has an active or cleaning sandbox. Keep the Worker paused and wait for all sessions to end and cleanup to finish before importing.');
}
const accountItems = accounts.map((account) => ({
	pk: `ACCOUNT#${account.id}`, sk: 'STATE', account_id: String(account.id),
	status: account.status, lease_id: account.lease_id ?? undefined, note: account.note ?? null,
	updated_at: Number(account.updated_at ?? 0), gsi1pk: `STATUS#${account.status}`,
	gsi1sk: `${pad(account.updated_at ?? 0)}#${account.id}`,
}));
const leaseItems = [];
for (const lease of leases) {
	const id = String(lease.id);
	const githubId = Number(lease.github_id);
	const startedAt = Number(lease.started_at);
	const expiresAt = Number(lease.expires_at);
	const endedAt = lease.ended_at === null ? undefined : Number(lease.ended_at);
	const item = {
		pk: `LEASE#${id}`, sk: 'META', id, account_id: String(lease.account_id),
		github_id: githubId, github_login: String(lease.github_login), started_at: startedAt,
		expires_at: expiresAt, ended_at: endedAt, end_reason: lease.end_reason ?? undefined,
		client_ip: lease.client_ip ?? null, gsi1pk: `USER#${githubId}`,
		gsi1sk: `START#${pad(startedAt)}#${id}`, gsi2pk: `DAY#${day(startedAt)}`,
		gsi2sk: `START#${pad(startedAt)}#${id}`,
	};
	if (endedAt === undefined) {
		item.gsi3pk = 'ACTIVE';
		item.gsi3sk = `EXPIRES#${pad(expiresAt)}#${id}`;
		leaseItems.push({ pk: `LOCK#${githubId}`, sk: 'ACTIVE', lease_id: id, created_at: startedAt });
	}
	leaseItems.push(item);
}

await writeItems(`${prefix}-accounts`, accountItems);
await writeItems(`${prefix}-leases`, leaseItems);
console.log(`Imported ${accountItems.length} accounts and ${leases.length} lease records into DynamoDB. No row data was printed.`);

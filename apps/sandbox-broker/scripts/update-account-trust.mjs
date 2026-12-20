import { IAMClient, GetRoleCommand, UpdateAssumeRolePolicyCommand } from '@aws-sdk/client-iam';
import { STSClient, AssumeRoleCommand } from '@aws-sdk/client-sts';

const accountId = process.argv[2];
const managementAccountId = process.env.MANAGEMENT_ACCOUNT_ID;
if (!/^\d{12}$/.test(accountId ?? '') || !/^\d{12}$/.test(managementAccountId ?? '')) {
	throw new Error('Usage: MANAGEMENT_ACCOUNT_ID=<id> node update-account-trust.mjs <sandbox-account-id>');
}

const credentials = await new STSClient({ region: 'us-east-1' }).send(new AssumeRoleCommand({
	RoleArn: `arn:aws:iam::${accountId}:role/OrganizationAccountAccessRole`,
	RoleSessionName: 'atlas-broker-trust-update',
}));
if (!credentials.Credentials) throw new Error(`Could not assume administrator role in ${accountId}`);
const iam = new IAMClient({
	region: 'us-east-1',
	credentials: {
		accessKeyId: credentials.Credentials.AccessKeyId,
		secretAccessKey: credentials.Credentials.SecretAccessKey,
		sessionToken: credentials.Credentials.SessionToken,
	},
});

const additions = [
	`arn:aws:iam::${managementAccountId}:role/atlas-sandbox-broker-lambda-eu-west-2`,
];
for (const roleName of ['AtlasLearner-eu-west-2', 'AtlasBroker-eu-west-2']) {
	let current;
	try {
		current = await iam.send(new GetRoleCommand({ RoleName: roleName }));
	} catch (error) {
		if (error?.name === 'NoSuchEntityException') {
			console.log(`${accountId} ${roleName}: not present; baseline has not been deployed`);
			continue;
		}
		throw error;
	}
	const policy = JSON.parse(decodeURIComponent(current.Role?.AssumeRolePolicyDocument ?? '{}'));
	let changed = false;
	for (const statement of policy.Statement ?? []) {
		if (statement.Effect !== 'Allow' || !['sts:AssumeRole', 'sts:*'].includes(statement.Action) && !(Array.isArray(statement.Action) && statement.Action.includes('sts:AssumeRole'))) continue;
		const principal = statement.Principal?.AWS;
		const principals = principal === undefined ? [] : Array.isArray(principal) ? principal : [principal];
		if (!principals.includes(`arn:aws:iam::${managementAccountId}:user/atlas-sandbox-broker`)) continue;
		for (const arn of additions) if (!principals.includes(arn)) { principals.push(arn); changed = true; }
		statement.Principal.AWS = principals;
	}
	if (!changed) {
		console.log(`${accountId} ${roleName}: trust already includes the Lambda role`);
		continue;
	}
	await iam.send(new UpdateAssumeRolePolicyCommand({ RoleName: roleName, PolicyDocument: JSON.stringify(policy) }));
	console.log(`${accountId} ${roleName}: added the AWS broker Lambda role`);
}

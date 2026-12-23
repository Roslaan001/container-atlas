import { execFileSync } from 'node:child_process';

const ouId = process.argv[2];
const region = process.argv[3];
const dryRun = process.argv[4] === '--dry-run';
if (!/^ou-[a-z0-9]{4,32}-[a-z0-9]{8,32}$/.test(ouId ?? '') || !/^[a-z]{2}(?:-gov)?-[a-z]+-\d$/.test(region ?? '')) {
	throw new Error('Usage: MANAGEMENT_REGION=<region> node allow-sandbox-region.mjs <sandbox-ou-id> <region>');
}

function aws(args) {
	return execFileSync('aws', [...args, '--region', 'us-east-1', '--output', 'json'], { encoding: 'utf8' });
}

const roots = JSON.parse(aws(['organizations', 'list-roots'])).Roots ?? [];
if (roots.length !== 1) throw new Error('Expected exactly one AWS Organizations root.');
const rootId = roots[0].Id;
const organization = JSON.parse(aws(['organizations', 'describe-organization'])).Organization;
const organizationId = organization?.Id;
if (!organizationId) throw new Error('Could not read the organization ID.');

const policies = JSON.parse(aws(['organizations', 'list-policies-for-target', '--target-id', rootId, '--filter', 'SERVICE_CONTROL_POLICY'])).Policies ?? [];
const policy = policies.find((item) => item.Name === 'AdvancedModeRegionRestrictionSecurityControlPolicy');
if (!policy) throw new Error('The root region restriction policy was not found; refusing to change organization policy.');
const targets = JSON.parse(aws(['organizations', 'list-targets-for-policy', '--policy-id', policy.Id])).Targets ?? [];
if (targets.length !== 1 || targets[0].TargetId !== rootId) throw new Error('The region restriction policy has additional direct targets; refusing to change it.');

const details = JSON.parse(aws(['organizations', 'describe-policy', '--policy-id', policy.Id])).Policy;
if (details.PolicySummary?.AwsManaged) throw new Error('The region policy is AWS managed; refusing a direct update.');
const content = JSON.parse(details.Content);
const floor = content.Statement?.find((statement) => statement.Sid === 'RegionFloor');
if (!floor) throw new Error('The root region restriction policy has no RegionFloor statement.');
floor.Condition ??= {};
floor.Condition['ForAllValues:StringNotLike'] = {
	'aws:PrincipalOrgPaths': `${organizationId}/${rootId}/${ouId}/*`,
};
const serialized = JSON.stringify(content);
if (dryRun) {
	console.log(`Would update ${policy.Name} so only principals in ${ouId} bypass the root region list; the Sandbox OU SCP must then enforce ${region}.`);
	process.exit(0);
}
const path = `/tmp/atlas-region-policy-${process.pid}.json`;
try {
	await import('node:fs/promises').then(({ writeFile }) => writeFile(path, serialized, { mode: 0o600 }));
	execFileSync('aws', ['organizations', 'update-policy', '--policy-id', policy.Id, '--content', `file://${path}`, '--region', 'us-east-1', '--output', 'json'], { stdio: 'ignore' });
} finally {
	await import('node:fs/promises').then(({ unlink }) => unlink(path).catch(() => {}));
}
console.log(`Organization region guard now exempts only principals in Sandbox OU ${ouId} from the root region list. The OU guardrail limits them to ${region}.`);

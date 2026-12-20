#!/usr/bin/env bash
# Deploy the Container Atlas sandbox into a dedicated AWS management account.
# Read sandbox/README.md first. Run with credentials for the NEW management account, never the
# account you use for anything else:
#
#   export AWS_PROFILE=atlas-sandbox-admin
#   BUDGET_EMAIL=you@example.com CALLBACK_SECRET=... ./sandbox/deploy.sh infra
#   ./sandbox/deploy.sh add-account you+atlas-sbx-1@example.com atlas-sbx-1
#   ./sandbox/deploy.sh code          # after changing sandbox/cleanup/handler.py
#   ./sandbox/deploy.sh status
set -euo pipefail

MANAGEMENT_REGION="${MANAGEMENT_REGION:-eu-west-1}"
SANDBOX_REGION="${SANDBOX_REGION:-eu-west-2}"
STACK=atlas-sandbox
STACKSET=atlas-sandbox-baseline-eu-west-2
BROKER_URL="${BROKER_URL:-https://container-atlas-sandbox.abdulsomad005.workers.dev}"
HERE="$(cd "$(dirname "$0")" && pwd)"
aws() { command aws --region "$MANAGEMENT_REGION" "$@"; }
sandbox_aws() { command aws --region "$SANDBOX_REGION" "$@"; }
# Organizations is global and uses the AWS CLI profile's configured endpoint region.
org_aws() { command aws "$@"; }

account_id() { aws sts get-caller-identity --query Account --output text; }
root_id() { org_aws organizations list-roots --query 'Roots[0].Id' --output text; }
ou_id() { aws cloudformation describe-stacks --stack-name "$STACK" --query "Stacks[0].Outputs[?OutputKey=='SandboxOuId'].OutputValue" --output text; }

sync_budget() {
	local ids current
	ids="$(org_aws organizations list-accounts-for-parent --parent-id "$(ou_id)" \
		--query 'Accounts[?Status==`ACTIVE`].Id' --output text | tr '\t' '\n' | sort -u | paste -sd, -)"
	if [[ -z "$ids" ]]; then
		echo "No active sandbox accounts yet; budget action remains disabled."
		return 0
	fi
	current="$(aws cloudformation describe-stacks --stack-name "$STACK" \
		--query "Stacks[0].Parameters[?ParameterKey=='SandboxAccountIds'].ParameterValue | [0]" --output text)"
	if [[ "$current" == "$ids" ]]; then
		echo "Sandbox budget already covers account IDs: $ids"
		return 0
	fi
	echo "== Scoping the sandbox monthly budget to account IDs: $ids"
	aws cloudformation update-stack --stack-name "$STACK" --use-previous-template \
		--capabilities CAPABILITY_NAMED_IAM --parameters \
		"ParameterKey=OrganizationRootId,UsePreviousValue=true" \
		"ParameterKey=OrganizationId,UsePreviousValue=true" \
		"ParameterKey=SandboxRegion,UsePreviousValue=true" \
		"ParameterKey=MonthlyBudgetUsd,UsePreviousValue=true" \
		"ParameterKey=BudgetEmail,UsePreviousValue=true" \
		"ParameterKey=BrokerUrl,UsePreviousValue=true" \
		"ParameterKey=CallbackSecret,UsePreviousValue=true" \
		"ParameterKey=SandboxAccountIds,ParameterValue=$ids" >/dev/null
	aws cloudformation wait stack-update-complete --stack-name "$STACK"
}

guard() {
	local mgmt
	mgmt="$(org_aws organizations describe-organization --query Organization.MasterAccountId --output text 2>/dev/null || true)"
	if [[ -z "$mgmt" ]]; then
		echo "No AWS Organization yet. Create one in this account first:"
		echo "  aws organizations create-organization --feature-set ALL"
		exit 1
	fi
	if [[ "$mgmt" != "$(account_id)" ]]; then
		echo "These credentials are for $(account_id), not the organization's management account ($mgmt)." >&2
		exit 1
	fi
	echo "Management account: $mgmt"
}

infra() {
	guard
	: "${BUDGET_EMAIL:?Set BUDGET_EMAIL (where budget alerts go)}"
	: "${CALLBACK_SECRET:?Set CALLBACK_SECRET (32+ characters; the same value goes into the broker Worker)}"
	local root org
	root="$(root_id)"
	org="$(org_aws organizations describe-organization --query Organization.Id --output text)"

	echo "== Enabling service control policies and StackSets trusted access"
	if ! org_aws organizations list-roots --query 'Roots[0].PolicyTypes[?Type==`SERVICE_CONTROL_POLICY`].Status' --output text | grep -q ENABLED; then
		org_aws organizations enable-policy-type --root-id "$root" --policy-type SERVICE_CONTROL_POLICY >/dev/null
	fi
	aws cloudformation activate-organizations-access

	echo "== Deploying the management stack ($STACK)"
	aws cloudformation deploy --stack-name "$STACK" --template-file "$HERE/infra/management.yaml" \
		--capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset \
		--parameter-overrides OrganizationRootId="$root" OrganizationId="$org" SandboxRegion="$SANDBOX_REGION" \
		BudgetEmail="$BUDGET_EMAIL" BrokerUrl="$BROKER_URL" CallbackSecret="$CALLBACK_SECRET" SandboxAccountIds=""

	code

	echo "== Deploying the per-account baseline StackSet ($STACKSET)"
	local params=(--template-body "file://$HERE/infra/account-baseline.yaml" --capabilities CAPABILITY_NAMED_IAM
		--parameters "ParameterKey=ManagementAccountId,ParameterValue=$(account_id)" "ParameterKey=RoleSuffix,ParameterValue=-eu-west-2")
	if aws cloudformation describe-stack-set --stack-set-name "$STACKSET" >/dev/null 2>&1; then
		aws cloudformation update-stack-set --stack-set-name "$STACKSET" "${params[@]}" \
			--permission-model SERVICE_MANAGED --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false \
			--deployment-targets "OrganizationalUnitIds=$(ou_id)" --regions "$SANDBOX_REGION" >/dev/null
	else
		aws cloudformation create-stack-set --stack-set-name "$STACKSET" "${params[@]}" \
			--permission-model SERVICE_MANAGED --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false >/dev/null
		aws cloudformation create-stack-instances --stack-set-name "$STACKSET" \
			--deployment-targets "OrganizationalUnitIds=$(ou_id)" --regions "$SANDBOX_REGION" >/dev/null
	fi

	cat <<EOF

Done. Next:
  1. Create the broker's access key and store it in the Worker (never commit it):
       aws iam create-access-key --user-name atlas-sandbox-broker
  2. Add sandbox accounts:  $0 add-account you+atlas-sbx-1@example.com atlas-sbx-1
  3. Confirm the budget alert subscription email AWS sends to $BUDGET_EMAIL.
EOF
}

code() {
	echo "== Uploading the cleanup function code"
	local zip
	zip="$(mktemp -d)/cleanup.zip"
	(cd "$HERE/cleanup" && zip -q "$zip" handler.py)
	aws lambda update-function-code --function-name atlas-sandbox-cleanup --zip-file "fileb://$zip" --query LastModified --output text
	aws lambda wait function-updated --function-name atlas-sandbox-cleanup
}

broker_code() {
	local zip
	( cd "$HERE/.." && npm run build:lambda --workspace=@container-atlas/sandbox-broker )
	zip="$(mktemp -d)/broker.zip"
	(cd "$HERE/../apps/sandbox-broker/dist" && zip -q "$zip" lambda.mjs)
	sandbox_aws lambda update-function-code --function-name atlas-sandbox-broker --zip-file "fileb://$zip" --query LastModified --output text
	sandbox_aws lambda wait function-updated --function-name atlas-sandbox-broker
}

broker_import() {
	guard
	echo "== Importing D1 account and lease history to DynamoDB"
	echo "Pause the old Worker first by setting MIGRATING=true, then wait until every session is ended and every account is cleaned."
	( cd "$HERE/.." && SANDBOX_REGION="$SANDBOX_REGION" npm run import:d1 --workspace=@container-atlas/sandbox-broker )
}

broker_secrets() {
	guard
	echo "== Updating GitHub OAuth and session secrets on the AWS broker"
	read -r -p "GitHub OAuth client ID: " GITHUB_CLIENT_ID
	read -r -s -p "GitHub OAuth client secret: " GITHUB_CLIENT_SECRET
	printf '\n'
	SESSION_SECRET="$(openssl rand -hex 32)"
	export GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET SESSION_SECRET
	( cd "$HERE/.." && SANDBOX_REGION="$SANDBOX_REGION" npm run configure:lambda-secrets --workspace=@container-atlas/sandbox-broker )
	unset GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET SESSION_SECRET
}

broker_pause() {
	echo "== Pausing learner traffic while leaving cleanup callbacks and the expiry sweep available"
	(cd "$HERE/../apps/sandbox-broker" && npx wrangler deploy --var MIGRATING:true --keep-vars --message "Pause sandbox during AWS broker migration")
}

broker_resume() {
	echo "== Resuming the Cloudflare broker"
	(cd "$HERE/../apps/sandbox-broker" && npx wrangler deploy --var MIGRATING:false --keep-vars --message "Resume sandbox broker")
}

broker_infra() {
	guard
	local org mgmt site accounts acct operation instance_regions operation_state update_output
	org="$(org_aws organizations describe-organization --query Organization.Id --output text)"
	mgmt="$(account_id)"
	site="${SITE_URL:-https://container-atlas.abdulsomad005.workers.dev}"
	echo "== Creating AWS broker API and DynamoDB tables"
	sandbox_aws cloudformation deploy --stack-name atlas-sandbox-broker --template-file "$HERE/infra/broker.yaml" \
		--capabilities CAPABILITY_NAMED_IAM --no-fail-on-empty-changeset \
		--parameter-overrides OrganizationId="$org" SandboxOuId="$(ou_id)" ManagementAccountId="$mgmt" SandboxRegion="$SANDBOX_REGION" ManagementRegion="$MANAGEMENT_REGION" SiteUrl="$site"
	echo "== Allowing the sandbox OU to use only its configured region under the organization region guardrail"
	node "$HERE/scripts/allow-sandbox-region.mjs" "$(ou_id)" "$SANDBOX_REGION"
	echo "== Granting cleanup Lambda access to mirror lease state during cutover"
	if ! update_output="$(aws cloudformation update-stack --stack-name "$STACK" --template-body "file://$HERE/infra/management.yaml" --capabilities CAPABILITY_NAMED_IAM \
		--parameters \
		"ParameterKey=OrganizationRootId,UsePreviousValue=true" \
		"ParameterKey=OrganizationId,UsePreviousValue=true" \
		"ParameterKey=SandboxRegion,ParameterValue=$SANDBOX_REGION" \
		"ParameterKey=SandboxAccountIds,UsePreviousValue=true" \
		"ParameterKey=MonthlyBudgetUsd,UsePreviousValue=true" \
		"ParameterKey=BudgetEmail,UsePreviousValue=true" \
		"ParameterKey=BrokerUrl,UsePreviousValue=true" \
		"ParameterKey=CallbackSecret,UsePreviousValue=true" \
		"ParameterKey=DdbTablePrefix,ParameterValue=atlas-sandbox" 2>&1)"; then
		if [[ "$update_output" != *"No updates are to be performed"* ]]; then
			echo "$update_output" >&2
			return 1
		fi
	fi
	aws cloudformation wait stack-update-complete --stack-name "$STACK"
	echo "== Creating or updating the eu-west-2 sandbox baseline StackSet"
	if ! update_output="$(aws cloudformation update-stack-set --stack-set-name "$STACKSET" --template-body "file://$HERE/infra/account-baseline.yaml" \
		--capabilities CAPABILITY_NAMED_IAM --parameters "ParameterKey=ManagementAccountId,ParameterValue=$mgmt" "ParameterKey=RoleSuffix,ParameterValue=-eu-west-2" \
		--permission-model SERVICE_MANAGED --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false \
		--query OperationId --output text 2>&1)"; then
		if [[ "$update_output" == *"StackSetNotFoundException"* || "$update_output" == *"does not exist"* ]]; then
			aws cloudformation create-stack-set --stack-set-name "$STACKSET" --template-body "file://$HERE/infra/account-baseline.yaml" \
				--capabilities CAPABILITY_NAMED_IAM --parameters "ParameterKey=ManagementAccountId,ParameterValue=$mgmt" "ParameterKey=RoleSuffix,ParameterValue=-eu-west-2" \
				--permission-model SERVICE_MANAGED --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false >/dev/null
		elif [[ "$update_output" != *"No updates are to be performed"* ]]; then
			echo "$update_output" >&2
			return 1
		fi
	else
		operation="$update_output"
		if [[ -n "$operation" && "$operation" != "None" ]]; then
			while :; do
				operation_state="$(aws cloudformation describe-stack-set-operation --stack-set-name "$STACKSET" --operation-id "$operation" --query StackSetOperation.Status --output text)"
				case "$operation_state" in
					SUCCEEDED) break ;;
					FAILED|STOPPED) echo "Sandbox baseline StackSet definition update $operation_state" >&2; return 1 ;;
					*) sleep 5 ;;
				esac
			done
		fi
	fi
	instance_regions="$(aws cloudformation list-stack-instances --stack-set-name "$STACKSET" --query "Summaries[?Region=='$SANDBOX_REGION'].Account" --output text)"
	if [[ -z "$instance_regions" || "$instance_regions" == "None" ]]; then
		operation="$(aws cloudformation create-stack-instances --stack-set-name "$STACKSET" \
			--deployment-targets "OrganizationalUnitIds=$(ou_id)" --regions "$SANDBOX_REGION" \
			--operation-preferences FailureToleranceCount=0,MaxConcurrentCount=1 \
			--query OperationId --output text)"
	else
		operation="$(aws cloudformation update-stack-set --stack-set-name "$STACKSET" \
			--deployment-targets "OrganizationalUnitIds=$(ou_id)" --regions "$SANDBOX_REGION" \
			--operation-preferences FailureToleranceCount=0,MaxConcurrentCount=1 \
			--query OperationId --output text)"
	fi
	while :; do
		operation_state="$(aws cloudformation describe-stack-set-operation --stack-set-name "$STACKSET" --operation-id "$operation" --query StackSetOperation.Status --output text)"
		case "$operation_state" in
			SUCCEEDED) break ;;
			FAILED|STOPPED) echo "Sandbox eu-west-2 baseline update $operation_state" >&2; return 1 ;;
			*) sleep 5 ;;
		esac
	done
	echo "== Verifying the AWS broker execution-role trust in each sandbox account"
	accounts="$(org_aws organizations list-accounts-for-parent --parent-id "$(ou_id)" --query 'Accounts[?Status==`ACTIVE`].Id' --output text)"
	for acct in $accounts; do
		MANAGEMENT_ACCOUNT_ID="$mgmt" node "$HERE/../apps/sandbox-broker/scripts/update-account-trust.mjs" "$acct"
	done
	code
	broker_code
	( cd "$HERE/.." && SOURCE_REGION="$MANAGEMENT_REGION" SANDBOX_REGION="$SANDBOX_REGION" npm run copy:lambda-secrets --workspace=@container-atlas/sandbox-broker )
	sandbox_aws cloudformation describe-stacks --stack-name atlas-sandbox-broker \
		--query "Stacks[0].Outputs[?OutputKey=='BrokerUrl'].OutputValue | [0]" --output text
}

add_account() {
	guard
	local email="${1:?Usage: $0 add-account EMAIL NAME}" name="${2:?Usage: $0 add-account EMAIL NAME}"
	echo "== Creating account $name ($email)"
	local req state acct
	req="$(org_aws organizations create-account --email "$email" --account-name "$name" --query CreateAccountStatus.Id --output text)"
	while :; do
		state="$(org_aws organizations describe-create-account-status --create-account-request-id "$req" --query CreateAccountStatus.State --output text)"
		[[ "$state" == IN_PROGRESS ]] || break
		sleep 10
	done
	if [[ "$state" != SUCCEEDED ]]; then
		org_aws organizations describe-create-account-status --create-account-request-id "$req" --query CreateAccountStatus.FailureReason --output text >&2
		exit 1
	fi
	acct="$(org_aws organizations describe-create-account-status --create-account-request-id "$req" --query CreateAccountStatus.AccountId --output text)"
	org_aws organizations move-account --account-id "$acct" --source-parent-id "$(root_id)" --destination-parent-id "$(ou_id)"
	sync_budget
	cat <<EOF
Account $acct is in the Sandbox OU. The StackSet deploys its baseline within a few minutes:
  aws cloudformation list-stack-instances --stack-set-name $STACKSET --query 'Summaries[].[Account,StackInstanceStatus.DetailedStatus]' --output table
When it shows SUCCEEDED, add the account to the broker's pool:
  (cd apps/sandbox-broker && npx wrangler d1 execute atlas-sandbox --remote --command "INSERT INTO accounts (id) VALUES ('$acct')")
EOF
}

status() {
	guard
	aws cloudformation list-stack-instances --stack-set-name "$STACKSET" \
		--query 'Summaries[].[Account,StackInstanceStatus.DetailedStatus]' --output table
	org_aws organizations list-accounts-for-parent --parent-id "$(ou_id)" --query 'Accounts[].[Id,Name,Status]' --output table
}

case "${1:-}" in
	infra) infra ;;
	code) guard; code ;;
	broker-infra) broker_infra ;;
	broker-code) guard; broker_code ;;
	broker-import) broker_import ;;
	broker-secrets) broker_secrets ;;
	broker-pause) broker_pause ;;
	broker-resume) broker_resume ;;
	add-account) shift; add_account "$@" ;;
	status) status ;;
	sync-budget) guard; sync_budget ;;
	*) echo "Usage: $0 {infra|code|broker-infra|broker-code|broker-import|broker-secrets|broker-pause|broker-resume|add-account|status|sync-budget}" >&2; exit 1 ;;
esac

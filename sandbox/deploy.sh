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

REGION="${SANDBOX_REGION:-eu-west-1}"
STACK=atlas-sandbox
STACKSET=atlas-sandbox-baseline
BROKER_URL="${BROKER_URL:-https://container-atlas-sandbox.abdulsomad005.workers.dev}"
HERE="$(cd "$(dirname "$0")" && pwd)"
aws() { command aws --region "$REGION" "$@"; }
org_aws() { command aws --region us-east-1 "$@"; }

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
		--parameter-overrides OrganizationRootId="$root" OrganizationId="$org" SandboxRegion="$REGION" \
		BudgetEmail="$BUDGET_EMAIL" BrokerUrl="$BROKER_URL" CallbackSecret="$CALLBACK_SECRET" SandboxAccountIds=""

	code

	echo "== Deploying the per-account baseline StackSet ($STACKSET)"
	local params=(--template-body "file://$HERE/infra/account-baseline.yaml" --capabilities CAPABILITY_NAMED_IAM
		--parameters "ParameterKey=ManagementAccountId,ParameterValue=$(account_id)")
	if aws cloudformation describe-stack-set --stack-set-name "$STACKSET" >/dev/null 2>&1; then
		aws cloudformation update-stack-set --stack-set-name "$STACKSET" "${params[@]}" \
			--permission-model SERVICE_MANAGED --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false \
			--deployment-targets "OrganizationalUnitIds=$(ou_id)" --regions "$REGION" >/dev/null
	else
		aws cloudformation create-stack-set --stack-set-name "$STACKSET" "${params[@]}" \
			--permission-model SERVICE_MANAGED --auto-deployment Enabled=true,RetainStacksOnAccountRemoval=false >/dev/null
		aws cloudformation create-stack-instances --stack-set-name "$STACKSET" \
			--deployment-targets "OrganizationalUnitIds=$(ou_id)" --regions "$REGION" >/dev/null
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
	add-account) shift; add_account "$@" ;;
	status) status ;;
	sync-budget) guard; sync_budget ;;
	*) sed -n '2,12p' "$0"; exit 1 ;;
esac

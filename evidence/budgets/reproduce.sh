#!/usr/bin/env bash
# Creates two temporary AWS Budgets (one scoped to a service, one to a cost allocation tag), with alerts on
# actual and forecasted spend sent to a temporary SNS topic (no email), reads them back, then deletes
# everything. Budgets without actions cost nothing; the SNS topic costs nothing unless it publishes.
# Spend amounts in the output are replaced with <amount> so no real account spending is published.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-us-east-1}   # AWS Budgets is a global service; its API lives in us-east-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
TOPIC=atlas-evidence-budget-alerts
B1=atlas-evidence-ecs-monthly; B2=atlas-evidence-tag-monthly
mask() { sed -E "s/$ACCOUNT/111122223333/g; s/(\"Amount\": )\"[0-9.]+\"/\1\"<amount>\"/g; s/(Amount\t)[0-9.]+/\1<amount>/g"; }
cleanup() {
  echo "== cleanup"
  for b in $B1 $B2; do aws budgets delete-budget --account-id "$ACCOUNT" --budget-name "$b" 2>/dev/null && echo "deleted budget $b" || true; done
  [ -n "${TOPIC_ARN:-}" ] && aws sns delete-topic --topic-arn "$TOPIC_ARN" && echo "deleted topic"
}
trap cleanup EXIT

TOPIC_ARN=$(aws sns create-topic --name $TOPIC --tags Key=project,Value=container-atlas --query TopicArn --output text)
# Let AWS Budgets publish to the topic.
aws sns set-topic-attributes --topic-arn "$TOPIC_ARN" --attribute-name Policy --attribute-value "$(cat <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"budgets.amazonaws.com"},"Action":"SNS:Publish","Resource":"$TOPIC_ARN",
 "Condition":{"StringEquals":{"aws:SourceAccount":"$ACCOUNT"}}}]}
JSON
)"
NOTIFS=$(cat <<JSON
[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":80,"ThresholdType":"PERCENTAGE"},
  "Subscribers":[{"SubscriptionType":"SNS","Address":"$TOPIC_ARN"}]},
 {"Notification":{"NotificationType":"FORECASTED","ComparisonOperator":"GREATER_THAN","Threshold":100,"ThresholdType":"PERCENTAGE"},
  "Subscribers":[{"SubscriptionType":"SNS","Address":"$TOPIC_ARN"}]}]
JSON
)

echo "== budget 1: US\$5 a month for Amazon Elastic Container Service, alerts at 80% actual and 100% forecast"
aws budgets create-budget --account-id "$ACCOUNT" --notifications-with-subscribers "$NOTIFS" --budget "$(cat <<JSON
{"BudgetName":"$B1","BudgetType":"COST","TimeUnit":"MONTHLY","BudgetLimit":{"Amount":"5","Unit":"USD"},
 "CostFilters":{"Service":["Amazon Elastic Container Service"]}}
JSON
)" && echo "created"

echo "== budget 2: the same, scoped to the cost allocation tag project=container-atlas"
echo "   tag status: $(aws ce list-cost-allocation-tags --tag-keys project --query 'CostAllocationTags[0].Status' --output text)"
aws budgets create-budget --account-id "$ACCOUNT" --budget "$(cat <<JSON
{"BudgetName":"$B2","BudgetType":"COST","TimeUnit":"MONTHLY","BudgetLimit":{"Amount":"5","Unit":"USD"},
 "CostFilters":{"TagKeyValue":["user:project\$container-atlas"]}}
JSON
)" 2>&1 | tail -1 && echo "(create-budget returned)"

echo "== reading them back"
for b in $B1 $B2; do
  aws budgets describe-budget --account-id "$ACCOUNT" --budget-name "$b" \
    --query 'Budget.{Name:BudgetName,Filters:CostFilters,Limit:BudgetLimit,Actual:CalculatedSpend.ActualSpend,Forecast:CalculatedSpend.ForecastedSpend,Updated:LastUpdatedTime}' \
    --output json 2>&1 | mask || true
done
aws budgets describe-notifications-for-budget --account-id "$ACCOUNT" --budget-name $B1 --output json | mask

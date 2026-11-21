#!/usr/bin/env bash
# Waits for a real AWS Budgets alert. Creates a US$0.01 monthly cost budget for the whole account, with an
# alert at 1% of actual spend, sent to an SNS topic that delivers into an SQS queue. Any account with spend
# this month is over that budget, so the alert fires on the next budget update. AWS says Budgets updates up
# to three times a day, so this runs in three steps:
#
#   ./alert-fires.sh start      # create the topic, queue and budget, and record the time
#   ./alert-fires.sh check      # read the queue; prints the alert and how long it took, if it has arrived
#   ./alert-fires.sh cleanup    # delete the budget, topic and queue
#
# COST: nothing in practice. Budgets without actions are free, and the SNS and SQS traffic (one message)
# is within their free tiers. Spend amounts and the account ID are masked in the output.
set -euo pipefail
export AWS_REGION=${AWS_REGION:-us-east-1}   # AWS Budgets is a global service; its API lives in us-east-1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
NAME=atlas-evidence-alert-fires
STATE=$(dirname "$0")/.alert-fires.state
mask() { sed -E "s/$ACCOUNT/111122223333/g; s/(US\\\$|\\\$)[0-9]+(\.[0-9]+)?/<amount>/g; s/(\"Amount\": ?)\"[0-9.]+\"/\1\"<amount>\"/g"; }

case "${1:-}" in
start)
  TOPIC_ARN=$(aws sns create-topic --name $NAME --tags Key=project,Value=container-atlas --query TopicArn --output text)
  aws sns set-topic-attributes --topic-arn "$TOPIC_ARN" --attribute-name Policy --attribute-value \
    "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"budgets.amazonaws.com\"},\"Action\":\"SNS:Publish\",\"Resource\":\"$TOPIC_ARN\",\"Condition\":{\"StringEquals\":{\"aws:SourceAccount\":\"$ACCOUNT\"}}}]}"
  QUEUE_URL=$(aws sqs create-queue --queue-name $NAME --tags project=container-atlas --query QueueUrl --output text)
  QUEUE_ARN=$(aws sqs get-queue-attributes --queue-url "$QUEUE_URL" --attribute-names QueueArn --query Attributes.QueueArn --output text)
  aws sqs set-queue-attributes --queue-url "$QUEUE_URL" --attributes "{\"MessageRetentionPeriod\":\"345600\",\"Policy\":\"{\\\"Version\\\":\\\"2012-10-17\\\",\\\"Statement\\\":[{\\\"Effect\\\":\\\"Allow\\\",\\\"Principal\\\":{\\\"Service\\\":\\\"sns.amazonaws.com\\\"},\\\"Action\\\":\\\"sqs:SendMessage\\\",\\\"Resource\\\":\\\"$QUEUE_ARN\\\",\\\"Condition\\\":{\\\"ArnEquals\\\":{\\\"aws:SourceArn\\\":\\\"$TOPIC_ARN\\\"}}}]}\"}"
  aws sns subscribe --topic-arn "$TOPIC_ARN" --protocol sqs --notification-endpoint "$QUEUE_ARN" --attributes RawMessageDelivery=true >/dev/null
  aws budgets create-budget --account-id "$ACCOUNT" \
    --budget "{\"BudgetName\":\"$NAME\",\"BudgetType\":\"COST\",\"TimeUnit\":\"MONTHLY\",\"BudgetLimit\":{\"Amount\":\"0.01\",\"Unit\":\"USD\"}}" \
    --notifications-with-subscribers "[{\"Notification\":{\"NotificationType\":\"ACTUAL\",\"ComparisonOperator\":\"GREATER_THAN\",\"Threshold\":1,\"ThresholdType\":\"PERCENTAGE\"},\"Subscribers\":[{\"SubscriptionType\":\"SNS\",\"Address\":\"$TOPIC_ARN\"}]}]"
  printf 'TOPIC_ARN=%s\nQUEUE_URL=%s\nSTARTED=%s\n' "$TOPIC_ARN" "$QUEUE_URL" "$(date -u +%s)" > "$STATE"
  echo "== $(date -u +%FT%TZ) created budget $NAME (limit <amount>, alert at 1% of actual spend) -> SNS -> SQS"
  ;;
check)
  . "$STATE"
  echo "== $(date -u +%FT%TZ) checking, $(( ($(date -u +%s) - STARTED) / 60 )) minutes after the budget was created"
  aws budgets describe-budget --account-id "$ACCOUNT" --budget-name $NAME \
    --query 'Budget.{updated:LastUpdatedTime,actual:CalculatedSpend.ActualSpend.Amount}' --output json | mask
  MSG=$(aws sqs receive-message --queue-url "$QUEUE_URL" --attribute-names SentTimestamp --wait-time-seconds 5 --visibility-timeout 0 --output json)
  if [ -z "$MSG" ] || [ "$(echo "$MSG" | jq '.Messages | length')" = 0 ]; then echo "no alert yet"; exit 0; fi
  SENT=$(echo "$MSG" | jq -r '.Messages[0].Attributes.SentTimestamp')
  echo "ALERT arrived at $(date -u -d @$((SENT / 1000)) +%FT%TZ), $(( (SENT / 1000 - STARTED) / 60 )) minutes after the budget was created:"
  echo "$MSG" | jq -r '.Messages[0].Body' | mask
  ;;
cleanup)
  . "$STATE"
  aws budgets delete-budget --account-id "$ACCOUNT" --budget-name $NAME && echo "deleted budget"
  aws sns delete-topic --topic-arn "$TOPIC_ARN" && echo "deleted topic"
  aws sqs delete-queue --queue-url "$QUEUE_URL" && echo "deleted queue"
  rm -f "$STATE"
  ;;
*) echo "usage: $0 start|check|cleanup" >&2; exit 2 ;;
esac

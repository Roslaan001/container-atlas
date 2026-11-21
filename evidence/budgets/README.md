# Evidence: AWS Budgets

Measurements for [`content/docs/cost/budgets.md`](../../content/docs/cost/budgets.md).

`reproduce.sh` creates a temporary SNS topic and two temporary cost budgets (one filtered to Amazon Elastic Container
Service, one to the cost allocation tag `project=container-atlas`) with alerts on actual and forecasted spend sent
to the topic, reads them back with spend amounts masked, and deletes everything. Free: budgets without actions cost
nothing, and the topic publishes nothing.

`run-2026-11-20.log` is the output from 2026-11-20. The last line comes from a separate check that recreated only
the tag budget, read whether its actual spend was zero, and deleted it.

## Does an alert actually fire? (started 2026-11-21)

`alert-fires.sh start` creates a US$0.01 monthly cost budget for the whole account with an alert at 1% of actual
spend, sent to an SNS topic that delivers into an SQS queue, so the alert can be read without an email address.
`alert-fires.sh check` reports whether it has arrived and how long after the budget was created;
`alert-fires.sh cleanup` deletes the budget, topic and queue. Free in practice. `alert-fires-2026-11-21.log`
records the checks so far: 93 minutes after creation, Budgets had not yet calculated any spend and no alert had
arrived. AWS says Budgets updates up to three times a day.

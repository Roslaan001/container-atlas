# Evidence: AWS Budgets

Measurements for [`content/docs/cost/budgets.md`](../../content/docs/cost/budgets.md).

`reproduce.sh` creates a temporary SNS topic and two temporary cost budgets (one filtered to Amazon Elastic Container
Service, one to the cost allocation tag `project=container-atlas`) with alerts on actual and forecasted spend sent
to the topic, reads them back with spend amounts masked, and deletes everything. Free: budgets without actions cost
nothing, and the topic publishes nothing.

`run-2026-11-20.log` is the output from 2026-11-20. The last line comes from a separate check that recreated only
the tag budget, read whether its actual spend was zero, and deleted it.

"""Tests for the sandbox cleanup function, against moto's in-memory AWS.

    python -m pytest sandbox/cleanup   # needs boto3, moto[all], pytest
"""

import io
import json
import os
import zipfile

import boto3
import pytest
from moto import mock_aws

os.environ.update({
    "AWS_DEFAULT_REGION": "eu-west-2",
    "AWS_ACCESS_KEY_ID": "testing",
    "AWS_SECRET_ACCESS_KEY": "testing",
    "SANDBOX_REGION": "eu-west-2",
    "RETRY_ATTEMPTS": "2",
    "RETRY_DELAY": "0",
    "CALLBACK_SECRET": "x" * 32,
})
os.environ.pop("BROKER_URL", None)

import handler  # noqa: E402

ACCOUNT = "123456789012"  # moto's default account: assume_role returns credentials for it


def zip_bytes():
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("app.py", "def handler(e, c):\n    return 1\n")
    return buf.getvalue()


@pytest.fixture(autouse=True)
def no_session_manager(monkeypatch):
    """moto doesn't implement ssm:DescribeSessions; the real call is a plain list-and-terminate."""
    monkeypatch.setattr(handler, "STEPS", [st if st is not handler.terminate_sessions else (lambda s: None) for st in handler.STEPS])


@pytest.fixture
def aws():
    with mock_aws():
        iam = boto3.client("iam")
        trust = json.dumps({"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Principal": {"Service": "lambda.amazonaws.com"}, "Action": "sts:AssumeRole"}]})
        for name in ("AtlasCleanup-eu-west-2", "AtlasLearner-eu-west-2", "atlas-lambda-eu-west-2"):
            iam.create_role(RoleName=name, AssumeRolePolicyDocument=trust)
        ec2 = boto3.client("ec2")
        vpc = ec2.create_vpc(CidrBlock="10.42.0.0/16")["Vpc"]["VpcId"]
        ec2.create_tags(Resources=[vpc], Tags=[{"Key": "Name", "Value": "atlas-sandbox"}])
        subnet = ec2.create_subnet(VpcId=vpc, CidrBlock="10.42.0.0/20", AvailabilityZone="eu-west-2a")["Subnet"]["SubnetId"]
        subnet_b = ec2.create_subnet(VpcId=vpc, CidrBlock="10.42.16.0/20", AvailabilityZone="eu-west-2b")["Subnet"]["SubnetId"]
        ec2.create_tags(Resources=[subnet], Tags=[{"Key": "Name", "Value": "atlas-sandbox-a"}])
        ec2.create_tags(Resources=[subnet_b], Tags=[{"Key": "Name", "Value": "atlas-sandbox-b"}])
        sg = ec2.create_security_group(GroupName="atlas-alb-public", Description="public", VpcId=vpc)["GroupId"]
        task_sg = ec2.create_security_group(GroupName="atlas-tasks", Description="tasks", VpcId=vpc)["GroupId"]
        endpoint_sg = ec2.create_security_group(GroupName="atlas-vpc-endpoints", Description="endpoints", VpcId=vpc)["GroupId"]
        yield {"vpc": vpc, "subnets": [subnet, subnet_b], "public_sg": sg, "task_sg": task_sg, "endpoint_sg": endpoint_sg}


def fill_account(env):
    """Create one of everything a learner can create."""
    ec2 = boto3.client("ec2")
    ec2.authorize_security_group_ingress(GroupId=env["public_sg"], IpPermissions=[
        {"IpProtocol": "tcp", "FromPort": 80, "ToPort": 80, "IpRanges": [{"CidrIp": "203.0.113.7/32"}]}])
    ecs = boto3.client("ecs")
    ecs.create_cluster(clusterName="lab")
    ecs.register_task_definition(family="web", networkMode="awsvpc", requiresCompatibilities=["FARGATE"], cpu="256", memory="512",
                                 containerDefinitions=[{"name": "web", "image": "nginx", "essential": True}])
    ecs.create_service(cluster="lab", serviceName="web", taskDefinition="web", desiredCount=1, launchType="FARGATE",
                       networkConfiguration={"awsvpcConfiguration": {"subnets": env["subnets"], "securityGroups": [env["public_sg"]], "assignPublicIp": "ENABLED"}})
    elb = boto3.client("elbv2")
    lb = elb.create_load_balancer(Name="lab", Subnets=env["subnets"], Scheme="internal")["LoadBalancers"][0]["LoadBalancerArn"]
    tg = elb.create_target_group(Name="web", Protocol="HTTP", Port=80, VpcId=env["vpc"], TargetType="ip")["TargetGroups"][0]["TargetGroupArn"]
    elb.create_listener(LoadBalancerArn=lb, Protocol="HTTP", Port=80, DefaultActions=[{"Type": "forward", "TargetGroupArn": tg}])
    boto3.client("lambda").create_function(FunctionName="hello", Runtime="python3.13", Role=f"arn:aws:iam::{ACCOUNT}:role/atlas-lambda-eu-west-2",
                                           Handler="app.handler", Code={"ZipFile": zip_bytes()})
    boto3.client("ecr").create_repository(repositoryName="lab/web")
    boto3.client("logs").create_log_group(logGroupName="/ecs/web")
    boto3.client("cloudwatch").put_metric_alarm(AlarmName="5xx", MetricName="HTTPCode_Target_5XX_Count", Namespace="AWS/ApplicationELB",
                                                Statistic="Sum", Period=60, EvaluationPeriods=1, Threshold=1, ComparisonOperator="GreaterThanThreshold")


def test_clean_empties_the_account(aws):
    fill_account(aws)
    assert handler.leftovers(handler.session_for(ACCOUNT)), "fixture should create resources"

    result = handler.handler({"mode": "clean", "account_id": ACCOUNT, "lease_id": "l1"})

    assert result == {"status": "available", "detail": ""}
    assert boto3.client("cloudwatch").describe_alarms()["MetricAlarms"] == []
    assert boto3.client("ecs").list_task_definitions(status="ACTIVE")["taskDefinitionArns"] == []


def test_clean_revokes_older_learner_sessions(aws):
    handler.handler({"mode": "clean", "account_id": ACCOUNT, "lease_id": "l1"})
    doc = boto3.client("iam").get_role_policy(RoleName="AtlasLearner-eu-west-2", PolicyName="AtlasRevokeOlderSessions")["PolicyDocument"]
    doc = json.loads(doc) if isinstance(doc, str) else doc
    stmt = doc["Statement"][0]
    assert stmt["Effect"] == "Deny" and stmt["Action"] == "*"
    assert "aws:TokenIssueTime" in stmt["Condition"]["DateLessThan"]


def test_clean_quarantines_when_something_is_left(aws, monkeypatch):
    fill_account(aws)
    # Simulate a step that silently does nothing.
    monkeypatch.setattr(handler, "STEPS", [st for st in handler.STEPS if st is not handler.delete_ecr])

    result = handler.handler({"mode": "clean", "account_id": ACCOUNT, "lease_id": "l1"})

    assert result["status"] == "quarantined"
    assert "repository lab/web" in result["detail"]


def test_clean_reports_to_the_broker(aws, monkeypatch):
    sent = []
    monkeypatch.setattr(handler, "report", lambda *a: sent.append(a))
    handler.handler({"mode": "clean", "account_id": ACCOUNT, "lease_id": "l9"})
    assert sent == [(ACCOUNT, "l9", "available", "")]


def test_report_signs_the_body(monkeypatch):
    captured = {}

    class Res:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b"ok"

    def fake_urlopen(req, timeout):
        captured["req"] = req
        return Res()

    monkeypatch.setenv("BROKER_URL", "https://broker.example")
    monkeypatch.setattr(handler.urllib.request, "urlopen", fake_urlopen)
    handler.report(ACCOUNT, "l1", "available", "")
    req = captured["req"]
    import hashlib, hmac
    expected = hmac.new(("x" * 32).encode(), req.data, hashlib.sha256).hexdigest()
    assert req.full_url == "https://broker.example/internal/cleanup-result"
    assert req.get_header("X-atlas-signature") == expected


def test_dynamodb_ready_report_updates_the_lease_and_account(monkeypatch):
    class Table:
        def __init__(self, name, item):
            self.name, self.item = name, item

        def get_item(self, **kwargs):
            return {"Item": self.item}

    leases = Table("atlas-sandbox-leases", {"account_id": ACCOUNT})
    accounts = Table("atlas-sandbox-accounts", {"status": "leased", "lease_id": "l1", "note": "preparing"})
    transactions = []

    class Client:
        def transact_write_items(self, **kwargs):
            transactions.append(kwargs)

    class Resource:
        meta = type("Meta", (), {"client": Client()})()

        def Table(self, name):
            return {leases.name: leases, accounts.name: accounts}[name]

    monkeypatch.setattr(handler.boto3, "resource", lambda *args, **kwargs: Resource())
    monkeypatch.setattr(handler.time, "time", lambda: 1000)

    handler.report_to_dynamodb("atlas-sandbox", ACCOUNT, "l1", "leased", "network ready")

    assert len(transactions) == 1
    writes = transactions[0]["TransactItems"]
    assert len(writes) == 2
    lease_update = writes[0]["Update"]
    account_update = writes[1]["Update"]
    assert lease_update["ExpressionAttributeValues"][":expires"] == {"N": "4600000"}
    assert account_update["ExpressionAttributeValues"][":none"] == {"NULL": True}
    assert account_update["ConditionExpression"] == "#status = :leased AND lease_id = :lease AND #note = :preparing"


def test_dynamodb_ready_report_retries_capacity_throttles(monkeypatch):
    attempts = []

    def update(**kwargs):
        attempts.append(kwargs)
        if len(attempts) < 3:
            raise handler.ClientError({"Error": {"Code": "ProvisionedThroughputExceededException", "Message": "slow down"}}, "UpdateItem")
        return {"ok": True}

    sleeps = []
    monkeypatch.setattr(handler.time, "sleep", sleeps.append)
    result = handler.with_capacity_retry(update, Key={"pk": "x"})

    assert result == {"ok": True}
    assert len(attempts) == 3
    assert sleeps == [0.2, 0.4]


def test_dynamodb_transaction_retries_capacity_cancellation(monkeypatch):
    attempts = []

    def transact(**kwargs):
        attempts.append(kwargs)
        if len(attempts) < 2:
            raise handler.ClientError({
                "Error": {"Code": "TransactionCanceledException", "Message": "retry"},
                "CancellationReasons": [{"Code": "ProvisionedThroughputExceeded"}, {"Code": "None"}],
            }, "TransactWriteItems")
        return {"ok": True}

    sleeps = []
    monkeypatch.setattr(handler.time, "sleep", sleeps.append)
    result = handler.with_capacity_retry(transact, TransactItems=[{}])

    assert result == {"ok": True}
    assert len(attempts) == 2
    assert sleeps == [0.2]


def test_dynamodb_transaction_does_not_retry_conditional_failure(monkeypatch):
    attempts = []

    def transact(**kwargs):
        attempts.append(kwargs)
        raise handler.ClientError({
            "Error": {"Code": "TransactionCanceledException", "Message": "condition failed"},
            "CancellationReasons": [{"Code": "ConditionalCheckFailed"}, {"Code": "ProvisionedThroughputExceeded"}],
        }, "TransactWriteItems")

    sleeps = []
    monkeypatch.setattr(handler.time, "sleep", sleeps.append)
    with pytest.raises(handler.ClientError):
        handler.with_capacity_retry(transact, TransactItems=[{}])

    assert len(attempts) == 1
    assert sleeps == []


def test_dynamodb_cleanup_reports_retry_throttled_writes(monkeypatch):
    class Table:
        def __init__(self, name, item):
            self.name, self.item = name, item
            self.updates = []
            self.deletes = []
            self._throttled = set()

        def _maybe_throttle(self, op):
            if op not in self._throttled:
                self._throttled.add(op)
                raise handler.ClientError({"Error": {"Code": "ProvisionedThroughputExceededException", "Message": "slow down"}}, op)

        def get_item(self, **kwargs):
            self._maybe_throttle("GetItem")
            return {"Item": self.item}

        def update_item(self, **kwargs):
            self._maybe_throttle("UpdateItem")
            self.updates.append(kwargs)

        def delete_item(self, **kwargs):
            self._maybe_throttle("DeleteItem")
            self.deletes.append(kwargs)

    leases = Table("atlas-sandbox-leases", {"account_id": ACCOUNT, "github_id": 42})
    accounts = Table("atlas-sandbox-accounts", {"status": "cleaning", "lease_id": "l1"})

    class Resource:
        def Table(self, name):
            return {leases.name: leases, accounts.name: accounts}[name]

    sleeps = []
    monkeypatch.setattr(handler.boto3, "resource", lambda *args, **kwargs: Resource())
    monkeypatch.setattr(handler.time, "time", lambda: 1000)
    monkeypatch.setattr(handler.time, "sleep", sleeps.append)

    handler.report_to_dynamodb("atlas-sandbox", ACCOUNT, "l1", "quarantined", "leftover: ecs")

    assert len(leases.updates) == 1
    assert len(leases.deletes) == 1
    assert len(accounts.updates) == 1
    assert accounts.updates[0]["ExpressionAttributeValues"][":status"] == "quarantined"
    assert len(sleeps) == 5


def test_dynamodb_cleanup_ignores_stale_account_transition(monkeypatch):
    class Table:
        def __init__(self, name, item, fail_update=False):
            self.name, self.item, self.fail_update = name, item, fail_update

        def get_item(self, **kwargs):
            return {"Item": self.item}

        def update_item(self, **kwargs):
            if self.fail_update:
                raise handler.ClientError({"Error": {"Code": "ConditionalCheckFailedException", "Message": "stale"}}, "UpdateItem")

    leases = Table("atlas-sandbox-leases", {"account_id": ACCOUNT, "github_id": 42})
    accounts = Table("atlas-sandbox-accounts", {"status": "cleaning", "lease_id": "l1"}, fail_update=True)

    class Resource:
        def Table(self, name):
            return {leases.name: leases, accounts.name: accounts}[name]

    monkeypatch.setattr(handler.boto3, "resource", lambda *args, **kwargs: Resource())
    monkeypatch.setattr(handler.time, "time", lambda: 1000)

    handler.report_to_dynamodb("atlas-sandbox", ACCOUNT, "l1", "available", "")


def test_watchdog_only_approves_bounded_vpc_lambda(aws):
    lam = boto3.client("lambda")
    for name, mem, timeout, vpc_config in (
        ("atlas-sandbox-lab", 512, 30, {"SubnetIds": [aws["subnets"][0]], "SecurityGroupIds": [aws["task_sg"]]}),
        ("big", 4096, 30, {}),
        ("slow", 512, 900, {}),
    ):
        lam.create_function(FunctionName=name, Runtime="python3.13", Role=f"arn:aws:iam::{ACCOUNT}:role/atlas-lambda-eu-west-2",
                            Handler="app.handler", Code={"ZipFile": zip_bytes()}, MemorySize=mem, Timeout=timeout,
                            VpcConfig=vpc_config)

    actions = handler.police(handler.session_for(ACCOUNT), ACCOUNT)

    throttled = sorted(a.split("throttled ")[1].split(" ")[0] for a in actions if "throttled " in a)
    assert throttled == ["big", "slow"]
    assert lam.get_function_concurrency(FunctionName="big")["ReservedConcurrentExecutions"] == 0
    assert lam.get_function_concurrency(FunctionName="slow")["ReservedConcurrentExecutions"] == 0
    assert lam.get_function_concurrency(FunctionName="atlas-sandbox-lab")["ReservedConcurrentExecutions"] == 1
    fn_arn = lam.get_function(FunctionName="atlas-sandbox-lab")["Configuration"]["FunctionArn"]
    assert lam.list_tags(Resource=fn_arn)["Tags"][handler.LAMBDA_APPROVED_TAG] == "true"


def test_watchdog_task_limit_is_account_wide_not_per_cluster():
    class Paginator:
        def __init__(self, op): self.op = op
        def paginate(self, **kwargs):
            if self.op == "list_clusters": return [{"clusterArns": ["cluster-a", "cluster-b"]}]
            if self.op == "list_tasks": return [{"taskArns": [f"{kwargs['cluster']}-{n}" for n in range(3)]}]
            return [{"Functions": []}]

    class Ecs:
        def __init__(self): self.stopped = []
        def get_paginator(self, op): return Paginator(op)
        def describe_tasks(self, cluster, tasks):
            return {"tasks": [{"taskArn": task, "cpu": "256", "memory": "512", "createdAt": int(task[-1])}
                              for task in tasks]}
        def stop_task(self, **kwargs): self.stopped.append(kwargs["task"])

    class Lambda:
        def get_paginator(self, op): return Paginator(op)

    class Ec2:
        def describe_vpcs(self, **_): return {"Vpcs": []}

    class Session:
        def __init__(self): self.ecs = Ecs()
        def client(self, name): return {"ecs": self.ecs, "lambda": Lambda(), "ec2": Ec2()}[name]

    session = Session()
    handler.police(session, ACCOUNT)

    assert len(session.ecs.stopped) == 2


def test_watchdog_skips_pending_unapproved_lab_function():
    class Paginator:
        def __init__(self, op): self.op = op
        def paginate(self, **kwargs):
            if self.op == "list_clusters": return [{"clusterArns": []}]
            if self.op == "list_functions":
                return [{"Functions": [{"FunctionName": handler.LAMBDA_FUNCTION_NAME,
                                        "FunctionArn": f"arn:aws:lambda:eu-west-2:{ACCOUNT}:function:{handler.LAMBDA_FUNCTION_NAME}"}]}]
            return []

    class Ecs:
        def get_paginator(self, op): return Paginator(op)

    class Lambda:
        def __init__(self): self.concurrency_calls = 0; self.tag_calls = 0
        def get_paginator(self, op): return Paginator(op)
        def get_function_configuration(self, FunctionName):
            return {"FunctionName": FunctionName, "MemorySize": 256, "Timeout": 10, "State": "Pending",
                    "LastUpdateStatus": "InProgress", "VpcConfig": {}}
        def list_tags(self, Resource): return {"Tags": {}}
        def put_function_concurrency(self, **kwargs): self.concurrency_calls += 1
        def tag_resource(self, **kwargs): self.tag_calls += 1

    class Ec2:
        def describe_vpcs(self, **_): return {"Vpcs": []}

    class Session:
        def __init__(self): self.lam = Lambda()
        def client(self, name): return {"ecs": Ecs(), "lambda": self.lam, "ec2": Ec2()}[name]

    session = Session()
    actions = handler.police(session, ACCOUNT)

    assert actions == []
    assert session.lam.concurrency_calls == 0
    assert session.lam.tag_calls == 0


def test_provision_reports_ready_only_after_endpoint_setup(monkeypatch):
    calls = []
    monkeypatch.setattr(handler, "session_for", lambda _: object())
    monkeypatch.setattr(handler, "provision_private_endpoints", lambda _s, lease: {"lease_id": lease})
    monkeypatch.setattr(handler, "report", lambda *args: calls.append(args))

    result = handler.handler({"mode": "provision", "account_id": ACCOUNT, "lease_id": "l1"})

    assert result["status"] == "leased"
    assert calls == [(ACCOUNT, "l1", "leased", '{"lease_id": "l1"}')]


def test_unknown_mode_is_rejected():
    with pytest.raises(ValueError):
        handler.handler({"mode": "nope"})
    with pytest.raises(ValueError):
        handler.handler({"mode": "clean", "account_id": "abc"})

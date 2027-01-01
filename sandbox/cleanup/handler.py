"""Container Atlas sandbox: wipe an account after a session, and police running sessions.

Invoked two ways (see docs/adr/0004-hosted-sandbox.md):

- {"mode": "clean", "account_id": "...", "lease_id": "..."} by the broker when a session ends.
  Revokes the learner's sessions, deletes everything a learner can create, checks the account is
  empty, and reports "available" or "quarantined" back to the broker.
- {"mode": "provision", ...} opens private AWS service endpoints for a new lease and reports when
  the environment is ready.
- {"mode": "watch"} every minute. In every sandbox account, stops oversized ECS tasks, and only
  approves one tightly bounded Lambda function after checking its network and resource limits.

Learners can only use what the Sandbox OU's service control policies allow, so this list of
resource types is complete for what they can create.
"""

import hashlib
import hmac
import json
import os
import time
import urllib.request
from datetime import datetime, timezone

import boto3
from botocore.exceptions import ClientError

REGION = os.environ.get("SANDBOX_REGION", "eu-west-2")
DDB_REGION = os.environ.get("DDB_REGION", REGION)

# Watchdog limits. Generous for every lab, useless for mining.
MAX_TASK_CPU = 1024  # CPU units (1 vCPU)
MAX_TASK_MEMORY = 4096  # MiB
MAX_RUNNING_TASKS = 4
MAX_FUNCTION_MEMORY = 1024  # MB
MAX_FUNCTION_TIMEOUT = 60  # seconds
LAMBDA_FUNCTION_NAME = "atlas-sandbox-lab"
LAMBDA_APPROVED_TAG = "AtlasSandboxApproved"
ENDPOINT_TAG = "AtlasManaged"
ENDPOINT_SERVICES = ("ecr.api", "ecr.dkr", "logs", "ssmmessages")

PUBLIC_ALB_GROUP = "atlas-alb-public"
LEARNER_ROLE = "AtlasLearner-eu-west-2"
REVOKE_POLICY = "AtlasRevokeOlderSessions"


def session_for(account_id):
    creds = boto3.client("sts").assume_role(
        RoleArn=f"arn:aws:iam::{account_id}:role/AtlasCleanup-eu-west-2",
        RoleSessionName="atlas-cleanup",
        DurationSeconds=3600,
    )["Credentials"]
    return boto3.session.Session(
        aws_access_key_id=creds["AccessKeyId"],
        aws_secret_access_key=creds["SecretAccessKey"],
        aws_session_token=creds["SessionToken"],
        region_name=REGION,
    )


def ignore_missing(fn, *args, **kwargs):
    """Call fn, treating "already gone" as success."""
    try:
        return fn(*args, **kwargs)
    except ClientError as e:
        code = e.response["Error"]["Code"]
        if code in ("ResourceNotFoundException", "NotFoundException", "ClusterNotFoundException",
                    "ServiceNotFoundException", "LoadBalancerNotFound", "TargetGroupNotFound",
                    "RepositoryNotFoundException", "InvalidNetworkInterfaceID.NotFound",
                    "InvalidPermission.NotFound", "NoSuchEntity"):
            return None
        raise


def paginate(client, op, key, **kwargs):
    for page in client.get_paginator(op).paginate(**kwargs):
        yield from page.get(key, [])


# --- Revoke ------------------------------------------------------------------------------------

def revoke_sessions(s):
    """Deny every learner session issued before now. New sessions are issued later, so they work."""
    now = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    s.client("iam").put_role_policy(
        RoleName=LEARNER_ROLE,
        PolicyName=REVOKE_POLICY,
        PolicyDocument=json.dumps({
            "Version": "2012-10-17",
            "Statement": [{
                "Effect": "Deny",
                "Action": "*",
                "Resource": "*",
                "Condition": {"DateLessThan": {"aws:TokenIssueTime": now}},
            }],
        }),
    )


def close_public_alb_group(s):
    ec2 = s.client("ec2")
    groups = ec2.describe_security_groups(Filters=[{"Name": "group-name", "Values": [PUBLIC_ALB_GROUP]}])
    for g in groups["SecurityGroups"]:
        if g["IpPermissions"]:
            ignore_missing(ec2.revoke_security_group_ingress, GroupId=g["GroupId"], IpPermissions=g["IpPermissions"])


def terminate_sessions(s):
    ssm = s.client("ssm")
    for sess in paginate(ssm, "describe_sessions", "Sessions", State="Active"):
        ignore_missing(ssm.terminate_session, SessionId=sess["SessionId"])


# --- Delete ------------------------------------------------------------------------------------

def delete_ecs(s):
    ecs = s.client("ecs")
    clusters = list(paginate(ecs, "list_clusters", "clusterArns"))
    for cluster in clusters:
        for svc in paginate(ecs, "list_services", "serviceArns", cluster=cluster):
            ignore_missing(ecs.update_service, cluster=cluster, service=svc, desiredCount=0)
            ignore_missing(ecs.delete_service, cluster=cluster, service=svc, force=True)
        for task in paginate(ecs, "list_tasks", "taskArns", cluster=cluster):
            ignore_missing(ecs.stop_task, cluster=cluster, task=task, reason="Sandbox session ended")
    # A cluster can only be deleted once its tasks have stopped and services are gone.
    for cluster in clusters:
        retry(lambda c=cluster: ignore_missing(ecs.delete_cluster, cluster=c), "ECS cluster")
    for arn in list(paginate(ecs, "list_task_definitions", "taskDefinitionArns", status="ACTIVE")):
        ignore_missing(ecs.deregister_task_definition, taskDefinition=arn)
    inactive = list(paginate(ecs, "list_task_definitions", "taskDefinitionArns", status="INACTIVE"))
    for i in range(0, len(inactive), 10):
        try:
            ecs.delete_task_definitions(taskDefinitions=inactive[i:i + 10])
        except (ClientError, AttributeError, NotImplementedError):
            pass  # Older API versions: deregistered definitions are harmless and free.


def delete_autoscaling(s):
    aas = s.client("application-autoscaling")
    for t in paginate(aas, "describe_scalable_targets", "ScalableTargets", ServiceNamespace="ecs"):
        ignore_missing(aas.deregister_scalable_target, ServiceNamespace="ecs",
                       ResourceId=t["ResourceId"], ScalableDimension=t["ScalableDimension"])


def delete_load_balancers(s):
    elb = s.client("elbv2")
    for lb in paginate(elb, "describe_load_balancers", "LoadBalancers"):
        ignore_missing(elb.delete_load_balancer, LoadBalancerArn=lb["LoadBalancerArn"])
    # Target groups can't be deleted while a load balancer still uses them.
    for tg in paginate(elb, "describe_target_groups", "TargetGroups"):
        retry(lambda arn=tg["TargetGroupArn"]: ignore_missing(elb.delete_target_group, TargetGroupArn=arn),
              "target group")


def delete_lambda(s):
    lam = s.client("lambda")
    for m in paginate(lam, "list_event_source_mappings", "EventSourceMappings"):
        ignore_missing(lam.delete_event_source_mapping, UUID=m["UUID"])
    for fn in paginate(lam, "list_functions", "Functions"):
        ignore_missing(lam.delete_function, FunctionName=fn["FunctionName"])
    for layer in paginate(lam, "list_layers", "Layers"):
        for v in paginate(lam, "list_layer_versions", "LayerVersions", LayerName=layer["LayerName"]):
            ignore_missing(lam.delete_layer_version, LayerName=layer["LayerName"], VersionNumber=v["Version"])


def delete_ecr(s):
    ecr = s.client("ecr")
    for repo in paginate(ecr, "describe_repositories", "repositories"):
        ignore_missing(ecr.delete_repository, repositoryName=repo["repositoryName"], force=True)


def delete_logs_and_alarms(s):
    logs = s.client("logs")
    for g in paginate(logs, "describe_log_groups", "logGroups"):
        ignore_missing(logs.delete_log_group, logGroupName=g["logGroupName"])
    cw = s.client("cloudwatch")
    alarms = [a["AlarmName"] for a in paginate(cw, "describe_alarms", "MetricAlarms")]
    for i in range(0, len(alarms), 100):
        cw.delete_alarms(AlarmNames=alarms[i:i + 100])
    dashboards = [d["DashboardName"] for d in paginate(cw, "list_dashboards", "DashboardEntries")]
    if dashboards:
        cw.delete_dashboards(DashboardNames=dashboards)


def delete_loose_network_interfaces(s):
    """Interfaces left by CloudShell VPC environments or Lambda, once nothing is attached."""
    ec2 = s.client("ec2")
    for eni in paginate(ec2, "describe_network_interfaces", "NetworkInterfaces",
                        Filters=[{"Name": "status", "Values": ["available"]}]):
        ignore_missing(ec2.delete_network_interface, NetworkInterfaceId=eni["NetworkInterfaceId"])


def delete_private_endpoints(s):
    ec2 = s.client("ec2")
    endpoints = list(paginate(ec2, "describe_vpc_endpoints", "VpcEndpoints",
                              Filters=[{"Name": f"tag:{ENDPOINT_TAG}", "Values": ["true"]}]))
    ids = [e["VpcEndpointId"] for e in endpoints]
    if ids:
        ignore_missing(ec2.delete_vpc_endpoints, VpcEndpointIds=ids)
        deadline = time.monotonic() + 180
        while True:
            remaining = list(paginate(ec2, "describe_vpc_endpoints", "VpcEndpoints",
                                      Filters=[{"Name": f"tag:{ENDPOINT_TAG}", "Values": ["true"]}]))
            if not remaining:
                return
            if time.monotonic() >= deadline:
                raise TimeoutError("private AWS endpoints were still deleting after three minutes")
            time.sleep(5)


def private_endpoint_ids(s, vpc_id):
    ec2 = s.client("ec2")
    endpoints = paginate(ec2, "describe_vpc_endpoints", "VpcEndpoints",
                         Filters=[{"Name": "vpc-id", "Values": [vpc_id]},
                                  {"Name": f"tag:{ENDPOINT_TAG}", "Values": ["true"]}])
    prefix = f"com.amazonaws.{REGION}."
    return {e["ServiceName"].removeprefix(prefix): e for e in endpoints if e["ServiceName"].startswith(prefix)}


def provision_private_endpoints(s, lease_id):
    """Open only private ECR, logs, and ECS Exec routes for the active lease."""
    ec2 = s.client("ec2")
    vpcs = ec2.describe_vpcs(Filters=[{"Name": "tag:Name", "Values": ["atlas-sandbox"]}])["Vpcs"]
    if len(vpcs) != 1:
        raise RuntimeError(f"expected one atlas-sandbox VPC, found {len(vpcs)}")
    vpc_id = vpcs[0]["VpcId"]
    subnets = ec2.describe_subnets(Filters=[{"Name": "vpc-id", "Values": [vpc_id]},
                                            {"Name": "tag:Name", "Values": ["atlas-sandbox-a"]}])["Subnets"]
    groups = ec2.describe_security_groups(Filters=[{"Name": "vpc-id", "Values": [vpc_id]},
                                                    {"Name": "group-name", "Values": ["atlas-vpc-endpoints"]}])["SecurityGroups"]
    if len(subnets) != 1 or len(groups) != 1:
        raise RuntimeError("sandbox endpoint subnet or security group is missing")
    subnet_id, group_id = subnets[0]["SubnetId"], groups[0]["GroupId"]
    found = private_endpoint_ids(s, vpc_id)
    waiting = []
    for short_name in ENDPOINT_SERVICES:
        service = f"com.amazonaws.{REGION}.{short_name}"
        endpoint = found.get(short_name)
        if endpoint and endpoint.get("State") == "available":
            continue
        if endpoint and endpoint.get("State") in ("pending", "pendingAcceptance"):
            waiting.append(endpoint["VpcEndpointId"])
            continue
        if endpoint:
            delete_private_endpoints(s)
            raise RuntimeError(f"private endpoint {short_name} is in state {endpoint.get('State')}")
        created = ec2.create_vpc_endpoint(
            VpcId=vpc_id,
            ServiceName=service,
            VpcEndpointType="Interface",
            SubnetIds=[subnet_id],
            SecurityGroupIds=[group_id],
            PrivateDnsEnabled=True,
            TagSpecifications=[{"ResourceType": "vpc-endpoint", "Tags": [
                {"Key": ENDPOINT_TAG, "Value": "true"},
                {"Key": "LeaseId", "Value": lease_id},
                {"Key": "Name", "Value": f"atlas-ephemeral-{short_name.replace('.', '-')}"},
            ]}],
        )["VpcEndpoint"]
        waiting.append(created["VpcEndpointId"])

    deadline = time.monotonic() + 240
    while waiting:
        current = ec2.describe_vpc_endpoints(VpcEndpointIds=waiting)["VpcEndpoints"]
        failed = [e for e in current if e.get("State") == "failed"]
        if failed:
            delete_private_endpoints(s)
            raise RuntimeError("private endpoint failed: " + ", ".join(e.get("ServiceName", "unknown") for e in failed))
        waiting = [e["VpcEndpointId"] for e in current if e.get("State") != "available"]
        if waiting and time.monotonic() >= deadline:
            raise TimeoutError("private AWS endpoints did not become available within four minutes")
        if waiting:
            time.sleep(5)
    return {"vpc_id": vpc_id, "services": list(ENDPOINT_SERVICES)}


def provision(account_id, lease_id):
    s = session_for(account_id)
    try:
        detail = json.dumps(provision_private_endpoints(s, lease_id))
    except Exception as e:
        try:
            delete_private_endpoints(s)
        except Exception as cleanup_error:
            e = RuntimeError(f"{e}; endpoint rollback failed: {cleanup_error}")
        detail = str(e)[:2000]
        print(json.dumps({"account_id": account_id, "lease_id": lease_id, "status": "quarantined", "detail": detail}))
        report(account_id, lease_id, "quarantined", detail)
        return {"status": "quarantined", "detail": detail}
    print(json.dumps({"account_id": account_id, "lease_id": lease_id, "status": "leased", "detail": detail}))
    report(account_id, lease_id, "leased", detail)
    return {"status": "leased", "detail": detail}


def retry(fn, what, attempts=None, delay=None):
    attempts = attempts or int(os.environ.get("RETRY_ATTEMPTS", "20"))
    delay = delay if delay is not None else float(os.environ.get("RETRY_DELAY", "15"))
    for i in range(attempts):
        try:
            return fn()
        except ClientError:
            if i == attempts - 1:
                raise
            time.sleep(delay)


# --- Verify ------------------------------------------------------------------------------------

def leftovers(s):
    """Everything a learner could have created that still exists. Empty means clean."""
    ecs, elb, lam, ecr, logs = (s.client(n) for n in ("ecs", "elbv2", "lambda", "ecr", "logs"))
    found = []
    # Deleted clusters can stay listed as INACTIVE for a while; only active ones count.
    arns = list(paginate(ecs, "list_clusters", "clusterArns"))
    for i in range(0, len(arns), 100):
        found += [f"ECS cluster {c['clusterName']}" for c in ecs.describe_clusters(clusters=arns[i:i + 100])["clusters"]
                  if c.get("status") == "ACTIVE"]
    found += [f"task definition {t}" for t in paginate(ecs, "list_task_definitions", "taskDefinitionArns", status="ACTIVE")]
    found += [f"load balancer {l['LoadBalancerName']}" for l in paginate(elb, "describe_load_balancers", "LoadBalancers")]
    found += [f"target group {t['TargetGroupName']}" for t in paginate(elb, "describe_target_groups", "TargetGroups")]
    found += [f"function {f['FunctionName']}" for f in paginate(lam, "list_functions", "Functions")]
    found += [f"repository {r['repositoryName']}" for r in paginate(ecr, "describe_repositories", "repositories")]
    found += [f"log group {g['logGroupName']}" for g in paginate(logs, "describe_log_groups", "logGroups")]
    ec2 = s.client("ec2")
    found += [f"private endpoint {e['ServiceName']}" for e in paginate(
        ec2, "describe_vpc_endpoints", "VpcEndpoints",
        Filters=[{"Name": f"tag:{ENDPOINT_TAG}", "Values": ["true"]}])]
    for g in ec2.describe_security_groups(Filters=[{"Name": "group-name", "Values": [PUBLIC_ALB_GROUP]}])["SecurityGroups"]:
        if g["IpPermissions"]:
            found.append("an inbound rule on atlas-alb-public")
    return found


# --- Watchdog ----------------------------------------------------------------------------------

def police(s, account_id):
    actions = []
    ecs = s.client("ecs")
    running = []
    for cluster in paginate(ecs, "list_clusters", "clusterArns"):
        arns = list(paginate(ecs, "list_tasks", "taskArns", cluster=cluster, desiredStatus="RUNNING"))
        for i in range(0, len(arns), 100):
            tasks = ecs.describe_tasks(cluster=cluster, tasks=arns[i:i + 100])["tasks"]
            running.extend((cluster, task) for task in tasks)
    running.sort(key=lambda pair: pair[1].get("createdAt") or 0)
    for n, (cluster, t) in enumerate(running):
        cpu, mem = int(t.get("cpu") or 0), int(t.get("memory") or 0)
        reason = None
        if cpu > MAX_TASK_CPU or mem > MAX_TASK_MEMORY:
            reason = f"Sandbox limit: tasks may use at most 1 vCPU and 4 GB (this one asked for {cpu} CPU units, {mem} MiB)"
        elif n >= MAX_RUNNING_TASKS:
            reason = f"Sandbox limit: at most {MAX_RUNNING_TASKS} running tasks per account"
        if reason:
            ecs.stop_task(cluster=cluster, task=t["taskArn"], reason=reason[:1024])
            actions.append(f"{account_id}: stopped {t['taskArn']} ({reason})")
    lam = s.client("lambda")
    ec2 = s.client("ec2")
    vpcs = ec2.describe_vpcs(Filters=[{"Name": "tag:Name", "Values": ["atlas-sandbox"]}])["Vpcs"]
    expected_vpc = vpcs[0]["VpcId"] if len(vpcs) == 1 else None
    groups = ec2.describe_security_groups(Filters=[{"Name": "vpc-id", "Values": [expected_vpc]},
                                                   {"Name": "group-name", "Values": ["atlas-tasks"]}])["SecurityGroups"] if expected_vpc else []
    expected_groups = {groups[0]["GroupId"]} if len(groups) == 1 else set()
    subnets = ec2.describe_subnets(Filters=[{"Name": "vpc-id", "Values": [expected_vpc]},
                                            {"Name": "tag:Name", "Values": ["atlas-sandbox-a", "atlas-sandbox-b"]}])["Subnets"] if expected_vpc else []
    expected_subnets = {subnet["SubnetId"] for subnet in subnets}
    for fn in paginate(lam, "list_functions", "Functions"):
        name = fn["FunctionName"]
        current = lam.get_function_configuration(FunctionName=name)
        config = current.get("VpcConfig", {})
        fn_subnets = set(config.get("SubnetIds", []))
        valid = (name == LAMBDA_FUNCTION_NAME
                 and current.get("MemorySize", 0) <= MAX_FUNCTION_MEMORY
                 and current.get("Timeout", 0) <= MAX_FUNCTION_TIMEOUT
                 and current.get("State") == "Active"
                 and current.get("LastUpdateStatus") == "Successful"
                 and set(config.get("SecurityGroupIds", [])) == expected_groups
                 and bool(fn_subnets) and fn_subnets <= expected_subnets)
        tags = lam.list_tags(Resource=fn["FunctionArn"]).get("Tags", {})
        approved = tags.get(LAMBDA_APPROVED_TAG) == "true"
        if (name == LAMBDA_FUNCTION_NAME and not approved
                and (current.get("State") == "Pending" or current.get("LastUpdateStatus") == "InProgress")):
            continue
        if valid:
            # Clamp concurrency before the approval tag permits invocation.
            lam.put_function_concurrency(FunctionName=name, ReservedConcurrentExecutions=1)
            if not approved:
                lam.tag_resource(Resource=fn["FunctionArn"], Tags={LAMBDA_APPROVED_TAG: "true"})
                actions.append(f"{account_id}: approved {name} (VPC-bound, {current.get('MemorySize')} MB, {current.get('Timeout')} s, concurrency 1)")
        else:
            lam.put_function_concurrency(FunctionName=name, ReservedConcurrentExecutions=0)
            if approved:
                lam.untag_resource(Resource=fn["FunctionArn"], TagKeys=[LAMBDA_APPROVED_TAG])
            actions.append(f"{account_id}: throttled {name} (function name, VPC or resource limits do not match policy)")
    return actions


def sandbox_accounts():
    org = boto3.client("organizations")
    return [a["Id"] for a in paginate(org, "list_accounts_for_parent", "Accounts", ParentId=os.environ["SANDBOX_OU_ID"])
            if a["Status"] == "ACTIVE"]


# --- Broker callback ---------------------------------------------------------------------------

def with_capacity_retry(operation, **kwargs):
    retryable = {"ProvisionedThroughputExceededException", "ThrottlingException", "RequestLimitExceeded", "InternalServerError"}
    retryable_transaction_reasons = {"ProvisionedThroughputExceeded", "ThrottlingError", "TransactionConflict"}
    for attempt in range(5):
        try:
            return operation(**kwargs)
        except ClientError as exc:
            code = exc.response["Error"]["Code"]
            reasons = [r.get("Code") for r in exc.response.get("CancellationReasons", []) if r.get("Code") not in (None, "None")]
            retry = code in retryable or (
                code == "TransactionCanceledException"
                and bool(reasons)
                and all(reason in retryable_transaction_reasons for reason in reasons)
            )
            if not retry or attempt == 4:
                raise
            time.sleep(0.2 * (2 ** attempt))

def report(account_id, lease_id, status, detail):
    # DynamoDB is the AWS broker's authoritative state store. Keep an optional
    # callback for rollback, but the mirror update above works without Cloudflare.
    ddb_prefix = os.environ.get("DDB_TABLE_PREFIX")
    if ddb_prefix:
        try:
            report_to_dynamodb(ddb_prefix, account_id, lease_id, status, detail)
        except Exception as e:
            # Cleanup must continue even if the broker mirror is temporarily unavailable.
            print(f"DynamoDB cleanup mirror failed for lease {lease_id}: {e}")

    url = os.environ.get("BROKER_URL")
    if not url:
        return
    body = json.dumps({"account_id": account_id, "lease_id": lease_id, "status": status, "detail": detail}).encode()
    sig = hmac.new(os.environ["CALLBACK_SECRET"].encode(), body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(f"{url}/internal/cleanup-result", data=body, method="POST",
                                 headers={"content-type": "application/json", "x-atlas-signature": sig})
    with urllib.request.urlopen(req, timeout=20) as res:
        res.read()


def report_to_dynamodb(prefix, account_id, lease_id, status, detail):
    """Mirror cleanup state into the AWS broker tables during the cutover window."""
    ddb = boto3.resource("dynamodb", region_name=DDB_REGION)
    accounts = ddb.Table(f"{prefix}-accounts")
    leases = ddb.Table(f"{prefix}-leases")
    lease_key = {"pk": f"LEASE#{lease_id}", "sk": "META"}
    account_key = {"pk": f"ACCOUNT#{account_id}", "sk": "STATE"}
    now = int(time.time() * 1000)
    lease = with_capacity_retry(leases.get_item, Key=lease_key, ConsistentRead=True).get("Item")
    if not lease or lease.get("account_id") != account_id:
        print(f"DynamoDB mirror skipped: lease {lease_id} not found")
        return

    if status == "leased":
        if lease.get("ended_at") is not None:
            return
        expires = now + 60 * 60 * 1000
        date = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        try:
            with_capacity_retry(ddb.meta.client.transact_write_items, TransactItems=[
                {
                    "Update": {
                        "TableName": leases.name,
                        "Key": {"pk": {"S": f"LEASE#{lease_id}"}, "sk": {"S": "META"}},
                        "UpdateExpression": "SET started_at = :now, expires_at = :expires, gsi1sk = :user_sort, gsi2pk = :day, gsi2sk = :day_sort, gsi3pk = :active, gsi3sk = :expiry_sort",
                        "ConditionExpression": "attribute_not_exists(ended_at)",
                        "ExpressionAttributeValues": {
                            ":now": {"N": str(now)}, ":expires": {"N": str(expires)},
                            ":user_sort": {"S": f"START#{now:013d}#{lease_id}"},
                            ":day": {"S": f"DAY#{date}"}, ":day_sort": {"S": f"START#{now:013d}#{lease_id}"},
                            ":active": {"S": "ACTIVE"}, ":expiry_sort": {"S": f"EXPIRES#{expires:013d}#{lease_id}"},
                        },
                    },
                },
                {
                    "Update": {
                        "TableName": accounts.name,
                        "Key": {"pk": {"S": f"ACCOUNT#{account_id}"}, "sk": {"S": "STATE"}},
                        "UpdateExpression": "SET #note = :none, updated_at = :now",
                        "ConditionExpression": "#status = :leased AND lease_id = :lease AND #note = :preparing",
                        "ExpressionAttributeNames": {"#note": "note", "#status": "status"},
                        "ExpressionAttributeValues": {
                            ":none": {"NULL": True}, ":now": {"N": str(now)},
                            ":leased": {"S": "leased"}, ":lease": {"S": lease_id}, ":preparing": {"S": "preparing"},
                        },
                    },
                },
            ])
        except ClientError as exc:
            # Conditional cancellation means this callback is stale or already applied.
            if exc.response["Error"]["Code"] != "TransactionCanceledException":
                raise
            account = with_capacity_retry(accounts.get_item, Key=account_key, ConsistentRead=True).get("Item") or {}
            if account.get("lease_id") == lease_id and account.get("status") == "leased" and account.get("note") is None:
                return
            if account.get("lease_id") != lease_id or account.get("status") != "leased":
                return
            raise
        return

    if status not in ("available", "quarantined"):
        print(f"DynamoDB mirror skipped: unknown status {status}")
        return

    if status == "quarantined":
        if lease.get("ended_at") is None:
            try:
                with_capacity_retry(
                    leases.update_item,
                    Key=lease_key,
                    UpdateExpression="SET ended_at = :now, end_reason = :reason REMOVE gsi3pk, gsi3sk",
                    ConditionExpression="attribute_not_exists(ended_at)",
                    ExpressionAttributeValues={":now": now, ":reason": "provision-failed"},
                )
            except ClientError as exc:
                if exc.response["Error"]["Code"] != "ConditionalCheckFailedException":
                    raise
        try:
            with_capacity_retry(
                leases.delete_item,
                Key={"pk": f"LOCK#{lease['github_id']}", "sk": "ACTIVE"},
                ConditionExpression="lease_id = :lease",
                ExpressionAttributeValues={":lease": lease_id},
            )
        except ClientError as exc:
            if exc.response["Error"]["Code"] != "ConditionalCheckFailedException":
                raise

    account = with_capacity_retry(accounts.get_item, Key=account_key, ConsistentRead=True).get("Item") or {}
    if account.get("lease_id") != lease_id:
        return
    new_status = "available" if status == "available" else "quarantined"
    try:
        with_capacity_retry(
            accounts.update_item,
            Key=account_key,
            UpdateExpression="SET #status = :status, #note = :note, updated_at = :now, gsi1pk = :gsi, gsi1sk = :sort REMOVE lease_id",
            ConditionExpression="lease_id = :lease",
            ExpressionAttributeNames={"#status": "status", "#note": "note"},
            ExpressionAttributeValues={
                ":status": new_status,
                ":note": detail if new_status == "quarantined" else (detail or None),
                ":now": now, ":gsi": f"STATUS#{new_status}", ":sort": f"{now:013d}#{account_id}", ":lease": lease_id,
            },
        )
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "ConditionalCheckFailedException":
            raise


# --- Entry point -------------------------------------------------------------------------------

STEPS = [revoke_sessions, close_public_alb_group, terminate_sessions, delete_autoscaling, delete_ecs,
         delete_load_balancers, delete_lambda, delete_ecr, delete_logs_and_alarms, delete_private_endpoints,
         delete_loose_network_interfaces]


def clean(account_id, lease_id):
    s = session_for(account_id)
    errors = []
    for step in STEPS:
        try:
            step(s)
        except Exception as e:  # Keep going: later steps may still succeed, and verify decides.
            errors.append(f"{step.__name__}: {e}")
    left = leftovers(s)
    status = "available" if not left else "quarantined"
    detail = "; ".join(left + errors)[:2000]
    print(json.dumps({"account_id": account_id, "lease_id": lease_id, "status": status, "detail": detail}))
    report(account_id, lease_id, status, detail)
    return {"status": status, "detail": detail}


def handler(event, context=None):
    mode = event.get("mode")
    if mode == "clean":
        if not str(event.get("account_id", "")).isdigit():
            raise ValueError("account_id is required")
        return clean(event["account_id"], event.get("lease_id", ""))
    if mode == "provision":
        if not str(event.get("account_id", "")).isdigit() or not event.get("lease_id"):
            raise ValueError("account_id and lease_id are required")
        return provision(event["account_id"], event["lease_id"])
    if mode == "watch":
        actions = []
        for account_id in sandbox_accounts():
            try:
                actions += police(session_for(account_id), account_id)
            except ClientError as e:
                actions.append(f"{account_id}: watchdog failed: {e}")
        for a in actions:
            print(a)
        return {"actions": actions}
    raise ValueError(f"unknown mode {mode!r}")

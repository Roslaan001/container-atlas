"""Container Atlas sandbox: wipe an account after a session, and police running sessions.

Invoked two ways (see docs/adr/0004-hosted-sandbox.md):

- {"mode": "clean", "account_id": "...", "lease_id": "..."} by the broker when a session ends.
  Revokes the learner's sessions, deletes everything a learner can create, checks the account is
  empty, and reports "available" or "quarantined" back to the broker.
- {"mode": "watch"} every 5 minutes. In every sandbox account, stops ECS tasks above the size
  limits and throttles Lambda functions above them, so a session can't be used for heavy compute.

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

# Watchdog limits. Generous for every lab, useless for mining.
MAX_TASK_CPU = 1024  # CPU units (1 vCPU)
MAX_TASK_MEMORY = 4096  # MiB
MAX_RUNNING_TASKS = 4
MAX_FUNCTION_MEMORY = 1024  # MB
MAX_FUNCTION_TIMEOUT = 60  # seconds

PUBLIC_ALB_GROUP = "atlas-alb-public"
LEARNER_ROLE = "AtlasLearner"
REVOKE_POLICY = "AtlasRevokeOlderSessions"


def session_for(account_id):
    creds = boto3.client("sts").assume_role(
        RoleArn=f"arn:aws:iam::{account_id}:role/AtlasCleanup",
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
    for g in ec2.describe_security_groups(Filters=[{"Name": "group-name", "Values": [PUBLIC_ALB_GROUP]}])["SecurityGroups"]:
        if g["IpPermissions"]:
            found.append("an inbound rule on atlas-alb-public")
    return found


# --- Watchdog ----------------------------------------------------------------------------------

def police(s, account_id):
    actions = []
    ecs = s.client("ecs")
    for cluster in paginate(ecs, "list_clusters", "clusterArns"):
        arns = list(paginate(ecs, "list_tasks", "taskArns", cluster=cluster, desiredStatus="RUNNING"))
        tasks = []
        for i in range(0, len(arns), 100):
            tasks += ecs.describe_tasks(cluster=cluster, tasks=arns[i:i + 100])["tasks"]
        tasks.sort(key=lambda t: t.get("createdAt") or 0)
        for n, t in enumerate(tasks):
            cpu, mem = int(t.get("cpu") or 0), int(t.get("memory") or 0)
            reason = None
            if cpu > MAX_TASK_CPU or mem > MAX_TASK_MEMORY:
                reason = f"Sandbox limit: tasks may use at most 1 vCPU and 4 GB (this one asked for {cpu} CPU units, {mem} MiB)"
            elif n >= MAX_RUNNING_TASKS:
                reason = f"Sandbox limit: at most {MAX_RUNNING_TASKS} running tasks per session"
            if reason:
                ecs.stop_task(cluster=cluster, task=t["taskArn"], reason=reason[:1024])
                actions.append(f"{account_id}: stopped {t['taskArn']} ({reason})")
    lam = s.client("lambda")
    for fn in paginate(lam, "list_functions", "Functions"):
        if fn.get("MemorySize", 0) > MAX_FUNCTION_MEMORY or fn.get("Timeout", 0) > MAX_FUNCTION_TIMEOUT:
            lam.put_function_concurrency(FunctionName=fn["FunctionName"], ReservedConcurrentExecutions=0)
            actions.append(f"{account_id}: throttled {fn['FunctionName']} "
                           f"({fn.get('MemorySize')} MB, {fn.get('Timeout')} s; limits {MAX_FUNCTION_MEMORY} MB, {MAX_FUNCTION_TIMEOUT} s)")
    return actions


def sandbox_accounts():
    org = boto3.client("organizations")
    return [a["Id"] for a in paginate(org, "list_accounts_for_parent", "Accounts", ParentId=os.environ["SANDBOX_OU_ID"])
            if a["Status"] == "ACTIVE"]


# --- Broker callback ---------------------------------------------------------------------------

def report(account_id, lease_id, status, detail):
    url = os.environ.get("BROKER_URL")
    if not url:
        return
    body = json.dumps({"account_id": account_id, "lease_id": lease_id, "status": status, "detail": detail}).encode()
    sig = hmac.new(os.environ["CALLBACK_SECRET"].encode(), body, hashlib.sha256).hexdigest()
    req = urllib.request.Request(f"{url}/internal/cleanup-result", data=body, method="POST",
                                 headers={"content-type": "application/json", "x-atlas-signature": sig})
    with urllib.request.urlopen(req, timeout=20) as res:
        res.read()


# --- Entry point -------------------------------------------------------------------------------

STEPS = [revoke_sessions, close_public_alb_group, terminate_sessions, delete_autoscaling, delete_ecs,
         delete_load_balancers, delete_lambda, delete_ecr, delete_logs_and_alarms, delete_loose_network_interfaces]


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

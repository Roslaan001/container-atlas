#!/usr/bin/env bash
# Does EKS Auto Mode consolidation cause errors for a serving app? Evidence for incident "Twenty-eight seconds nobody
# deployed", measured only from inside the VPC, so the local network can't play a part.
#
# On an Auto Mode cluster (the stack from ../eks-auto-mode), a two-replica web app sits behind an internal ALB that Auto
# Mode creates from an Ingress. The app stops the moment it gets SIGTERM, without draining, like the Beanstalk lab's.
# A Fargate task in the same VPC requests the ALB every second for the whole run. Each cycle:
#   1. a "filler" Deployment that only reserves CPU makes Auto Mode add capacity, and the web pods are spread again;
#   2. the filler is deleted, so a node is underused and Auto Mode consolidates it, evicting whatever web pod is on it.
# Before the cycles, three rolling restarts without and three with a 15-second preStop sleep measure the same app
# during deploys (evidence for the "Handle SIGTERM" practice), also only from inside the VPC.
# Kubernetes events (evictions, node disruption) and every request are recorded with UTC times, with a per-phase summary.
#
# COST: about US$0.55. The EKS cluster (US$0.10/h) for about 1.75 hours, two or three small nodes, an ALB for about
# 45 minutes, and a 0.25 vCPU Fargate task. Everything is deleted at the end, including on failure, and checked.
# Needs: AWS CLI v2, kubectl, python3. Uses AWS_REGION (default eu-west-2). Run alone (EC2 vCPU quota, VPC limit).
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-auto-evidence; CLUSTER=atlas-auto-evidence; TEMPLATE=../eks-auto-mode/stack.yaml
P=atlas-consolidation-probe; CYCLES=${CYCLES:-3}; ROLLOUTS=${ROLLOUTS:-1}
OUT=captures-$(date -u +%F); mkdir -p $OUT
KUBECONFIG=$(mktemp); export KUBECONFIG
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
el() { echo; echo "[$(date -u +%T)] $*"; }
waitfor() { local end=$(( $(date +%s) + $1 )); shift; until "$@" >/dev/null 2>&1; do [ "$(date +%s)" -ge $end ] && return 1; sleep 10; done; }
vpc() { aws ec2 describe-vpcs --filters Name=tag:lab,Values=eks-auto-mode --query 'Vpcs[0].VpcId' --output text; }
lbs() { local v; v=$(vpc); [ "$v" = None ] && return; aws elbv2 describe-load-balancers --query "LoadBalancers[?VpcId=='$v'].LoadBalancerArn" --output text; }

probe_stop() {
  local t; t=$(cat /tmp/$P.task 2>/dev/null); [ -z "$t" ] && return
  aws ecs stop-task --cluster $P --task "$t" >/dev/null 2>&1 && aws ecs wait tasks-stopped --cluster $P --tasks "$t"
  el "in-VPC probe log: one line per request, saved to $OUT/probe.log"
  # get-log-events returns a page at a time; follow the forward token until it stops changing.
  local tok="" prev="x" args=()
  : > $OUT/probe.log
  while [ "$tok" != "$prev" ]; do
    prev=$tok; args=(); [ -n "$tok" ] && args=(--next-token "$tok")
    aws logs get-log-events --log-group-name /container-atlas/$P --log-stream-name "probe/probe/${t##*/}" --start-from-head "${args[@]}" \
      --output json > /tmp/$P-page.json || break
    python3 -I -c 'import json,sys; [print(e["message"]) for e in json.load(open(sys.argv[1]))["events"]]' /tmp/$P-page.json >> $OUT/probe.log
    tok=$(python3 -I -c 'import json,sys; print(json.load(open(sys.argv[1]))["nextForwardToken"])' /tmp/$P-page.json)
  done
  echo "$(grep -c -E '^[0-9:]{8} ' $OUT/probe.log) requests; $(grep -E '^[0-9:]{8} ' $OUT/probe.log | grep -c -v ' 200 ') not HTTP 200:"
  grep -E '^[0-9:]{8} ' $OUT/probe.log | grep -v ' 200 '; grep -v -E '^[0-9:]{8} ' $OUT/probe.log
  rm -f /tmp/$P.task
}
cleanup() {
  el "cleanup"
  probe_stop
  aws ecs delete-cluster --cluster $P >/dev/null 2>&1
  for arn in $(aws ecs list-task-definitions --family-prefix $P --query 'taskDefinitionArns[]' --output text 2>/dev/null); do
    aws ecs deregister-task-definition --task-definition "$arn" >/dev/null; aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null
  done
  aws iam detach-role-policy --role-name $P --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy >/dev/null 2>&1
  aws iam delete-role --role-name $P >/dev/null 2>&1
  aws logs delete-log-group --log-group-name /container-atlas/$P >/dev/null 2>&1
  [ -n "${EVPID:-}" ] && kill $EVPID 2>/dev/null
  if aws eks describe-cluster --name $CLUSTER >/dev/null 2>&1; then
    aws eks update-kubeconfig --name $CLUSTER >/dev/null 2>&1
    # The ALB belongs to the Ingress: delete it first and wait, or the VPC can't be deleted.
    kubectl delete ingress --all -n demo --wait=true --timeout=5m >/dev/null 2>&1
    waitfor 600 sh -c "[ -z \"\$(aws elbv2 describe-load-balancers --query \"LoadBalancers[?VpcId=='$(vpc)'].LoadBalancerArn\" --output text)\" ]" \
      && echo "ALB deleted" || echo "ALB STILL THERE after 10 minutes"
    kubectl delete namespace demo --wait=false >/dev/null 2>&1
    sleep 60
  fi
  # Security groups the load balancer controller created would block the VPC's deletion.
  local v; v=$(vpc)
  if [ "$v" != None ]; then
    for sg in $(aws ec2 describe-security-groups --filters Name=vpc-id,Values=$v --query "SecurityGroups[?GroupName!='default' && Tags[?Key=='elbv2.k8s.aws/cluster' || Key=='eks:eks-cluster-name']].GroupId" --output text); do
      aws ec2 delete-security-group --group-id $sg >/dev/null 2>&1 && echo "deleted leftover security group $sg"
    done
  fi
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted" || echo "STACK DELETE FAILED: check the stack's events"
  echo "-- left behind (each should be empty)"
  echo "cluster: $(aws eks describe-cluster --name $CLUSTER --query cluster.status --output text 2>/dev/null)"
  echo "instances: $(aws ec2 describe-instances --include-managed-resources --filters Name=tag:eks:eks-cluster-name,Values=$CLUSTER Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
  echo "load balancers: $(lbs)"
  echo "VPC: $(aws ec2 describe-vpcs --filters Name=tag:lab,Values=eks-auto-mode --query 'Vpcs[].VpcId' --output text)"
  echo "probe: $(aws ecs describe-clusters --clusters $P --query 'clusters[?status==`ACTIVE`].clusterName' --output text) $(aws iam get-role --role-name $P --query Role.RoleName --output text 2>/dev/null)"
}
trap cleanup EXIT

if [ "${CLEANUP_ONLY:-0}" = 1 ]; then
  trap - EXIT
  cleanup
  exit 0
fi

probe_start() {  # probe_start <url>: a Fargate task in the cluster's subnet that requests <url> every second
  aws iam create-role --role-name $P --tags Key=project,Value=container-atlas --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ecs-tasks.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
  aws iam attach-role-policy --role-name $P --policy-arn arn:aws:iam::aws:policy/service-role/AmazonECSTaskExecutionRolePolicy
  aws logs create-log-group --log-group-name /container-atlas/$P --tags project=container-atlas
  aws logs put-retention-policy --log-group-name /container-atlas/$P --retention-in-days 1
  aws ecs create-cluster --cluster-name $P --tags key=project,value=container-atlas >/dev/null
  local subnet sg role v; v=$(vpc)
  subnet=$(aws ec2 describe-subnets --filters Name=vpc-id,Values=$v --query 'Subnets[0].SubnetId' --output text)
  sg=$(aws ec2 describe-security-groups --filters Name=vpc-id,Values=$v Name=group-name,Values=default --query 'SecurityGroups[0].GroupId' --output text)
  role=$(aws iam get-role --role-name $P --query Role.Arn --output text)
  sleep 15   # let the new role propagate
  python3 -I - "$1" "$role" "$AWS_REGION" > /tmp/$P-td.json <<'PY'
import json, sys
url, role, region = sys.argv[1:]
code = """import signal, sys, time, urllib.request, urllib.error
url = sys.argv[1]; n = bad = 0
def summary(*_):
    print(f"in-VPC probe: {n} requests, {bad} not HTTP 200", flush=True); sys.exit(0)
signal.signal(signal.SIGTERM, summary)
while True:
    t = time.time()
    try:
        with urllib.request.urlopen(url, timeout=5) as r: code, body = r.status, r.read(100).decode(errors="replace").strip()
    except urllib.error.HTTPError as e: code, body = e.code, ""
    except Exception as e: code, body = type(e).__name__, ""
    n += 1; bad += code != 200
    print(time.strftime("%H:%M:%S", time.gmtime(t)), code, body or "-", f"{time.time() - t:.2f}s", flush=True)
    time.sleep(max(0, 1 - (time.time() - t)))
"""
print(json.dumps({"family": "atlas-consolidation-probe", "requiresCompatibilities": ["FARGATE"], "networkMode": "awsvpc", "cpu": "256", "memory": "512",
  "executionRoleArn": role, "tags": [{"key": "project", "value": "container-atlas"}],
  "containerDefinitions": [{"name": "probe", "image": "public.ecr.aws/docker/library/python:3.13-alpine", "essential": True, "stopTimeout": 10,
    "command": ["python", "-c", code, url],
    "logConfiguration": {"logDriver": "awslogs", "options": {"awslogs-group": "/container-atlas/atlas-consolidation-probe", "awslogs-region": region, "awslogs-stream-prefix": "probe"}}}]}))
PY
  aws ecs register-task-definition --cli-input-json "file:///tmp/$P-td.json" >/dev/null
  aws ecs run-task --cluster $P --launch-type FARGATE --task-definition $P \
    --network-configuration "awsvpcConfiguration={subnets=[$subnet],securityGroups=[$sg],assignPublicIp=ENABLED}" \
    --tags key=project,value=container-atlas --query 'tasks[0].taskArn' --output text > /tmp/$P.task
  aws ecs wait tasks-running --cluster $P --tasks "$(cat /tmp/$P.task)" && echo "probe running: $(cut -d/ -f3 /tmp/$P.task)"
}

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1), kubectl $(kubectl version --client -o json | python3 -c 'import json,sys; print(json.load(sys.stdin)["clientVersion"]["gitVersion"])')"
el "creating the stack (about 12 minutes)"
aws cloudformation deploy --stack-name $STACK --template-file $TEMPLATE --capabilities CAPABILITY_IAM --tags project=container-atlas lab=eks-auto-mode >/dev/null || { echo "stack failed"; exit 1; }
aws eks update-kubeconfig --name $CLUSTER >/dev/null
echo "cluster: $(aws eks describe-cluster --name $CLUSTER --query 'cluster.[version,platformVersion]' --output text)"
kubectl get nodepool general-purpose -o jsonpath='{"general-purpose disruption: "}{.spec.disruption}{"\n"}'

# EKS 1.37 changed the immutable built-in pools to Balanced. Use a dedicated pool so this
# probe can explicitly exercise underutilized-node consolidation across supported versions.
kubectl apply -f - <<'YAML'
apiVersion: karpenter.sh/v1
kind: NodePool
metadata: { name: atlas-consolidation }
spec:
  template:
    metadata: { labels: { atlas.container-atlas.io/pool: consolidation } }
    spec:
      nodeClassRef: { group: eks.amazonaws.com, kind: NodeClass, name: default }
      requirements:
        - { key: karpenter.sh/capacity-type, operator: In, values: [on-demand] }
        - { key: kubernetes.io/arch, operator: In, values: [amd64] }
        - { key: eks.amazonaws.com/instance-category, operator: In, values: [c, m, r] }
        - { key: eks.amazonaws.com/instance-cpu, operator: In, values: ["2", "4"] }
  disruption:
    consolidationPolicy: WhenEmptyOrUnderutilized
    consolidateAfter: 30s
    budgets: [{ nodes: "10%" }]
YAML
kubectl get nodepool atlas-consolidation -o jsonpath='{"probe nodepool disruption: "}{.spec.disruption}{"\n"}'

el "the app: two replicas that stop at once on SIGTERM, a PodDisruptionBudget, and an internal ALB"
kubectl apply -f - <<'YAML'
apiVersion: eks.amazonaws.com/v1
kind: IngressClassParams
metadata: { name: atlas-alb }
spec: { scheme: internal }
---
apiVersion: networking.k8s.io/v1
kind: IngressClass
metadata: { name: atlas-alb }
spec:
  controller: eks.amazonaws.com/alb
  parameters: { apiGroup: eks.amazonaws.com, kind: IngressClassParams, name: atlas-alb }
---
apiVersion: v1
kind: Namespace
metadata: { name: demo }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: web, namespace: demo }
spec:
  replicas: 2
  selector: { matchLabels: { app: web } }
  template:
    metadata: { labels: { app: web } }
    spec:
      nodeSelector: { atlas.container-atlas.io/pool: consolidation }
      topologySpreadConstraints:
        - { maxSkew: 1, topologyKey: kubernetes.io/hostname, whenUnsatisfiable: ScheduleAnyway, labelSelector: { matchLabels: { app: web } } }
      containers:
        - name: web
          image: public.ecr.aws/docker/library/python:3.13-alpine
          # Answers with the pod's name; exits immediately on SIGTERM, without draining.
          command: ["python", "-c", "import os, signal, sys, http.server\nsignal.signal(signal.SIGTERM, lambda *_: sys.exit(0))\nname = os.environ['HOSTNAME'].encode()\nclass H(http.server.BaseHTTPRequestHandler):\n    def do_GET(self):\n        self.send_response(200); self.send_header('Content-Length', str(len(name))); self.end_headers(); self.wfile.write(name)\n    def log_message(self, *a): pass\nhttp.server.ThreadingHTTPServer(('', 8080), H).serve_forever()"]
          ports: [{ containerPort: 8080 }]
          resources: { requests: { cpu: 250m, memory: 128Mi } }
          readinessProbe: { httpGet: { path: /, port: 8080 }, periodSeconds: 5 }
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: web, namespace: demo }
spec: { minAvailable: 1, selector: { matchLabels: { app: web } } }
---
apiVersion: v1
kind: Service
metadata: { name: web, namespace: demo }
spec: { selector: { app: web }, ports: [{ port: 80, targetPort: 8080 }] }
---
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: web
  namespace: demo
  annotations: { alb.ingress.kubernetes.io/target-type: ip }
spec:
  ingressClassName: atlas-alb
  rules: [{ http: { paths: [{ path: /, pathType: Prefix, backend: { service: { name: web, port: { number: 80 } } } }] } }]
YAML
waitfor 900 kubectl -n demo rollout status deploy/web --timeout=5s || { echo "web never became ready"; exit 1; }
waitfor 600 sh -c "kubectl -n demo get ingress web -o jsonpath='{.status.loadBalancer.ingress[0].hostname}' | grep -q elb" || { echo "no ALB after 10 minutes"; exit 1; }
ALB=$(kubectl -n demo get ingress web -o jsonpath='{.status.loadBalancer.ingress[0].hostname}')
echo "ALB: ${ALB%%.*}…"
LB_ARN=$(lbs); TG=$(aws elbv2 describe-target-groups --load-balancer-arn "$LB_ARN" --query 'TargetGroups[0].TargetGroupArn' --output text)
aws elbv2 describe-target-group-attributes --target-group-arn "$TG" --query "Attributes[?Key=='deregistration_delay.timeout_seconds']" --output text
aws elbv2 describe-target-groups --target-group-arns "$TG" --query 'TargetGroups[0].[HealthCheckIntervalSeconds,HealthyThresholdCount,UnhealthyThresholdCount]' --output text | sed 's/^/health check interval, healthy, unhealthy: /'
healthy_targets() {
  local healthy
  healthy=$(aws elbv2 describe-target-health --target-group-arn "$TG" \
    --query 'length(TargetHealthDescriptions[?TargetHealth.State==`healthy`])' --output text) || return 1
  [ "${healthy:-0}" -ge 2 ]
}
if waitfor 600 healthy_targets; then
  echo "target-health check: at least two targets healthy"
else
  aws elbv2 describe-target-health --target-group-arn "$TG" \
    --query 'TargetHealthDescriptions[].{id:Target.Id,state:TargetHealth.State,reason:TargetHealth.Reason,description:TargetHealth.Description}' \
    --output table
  echo "target-health check: fewer than two targets healthy after 10 minutes"
fi

el "recording Kubernetes events (pods in demo, nodes, node claims) to $OUT/events.log"
kubectl get events -A --watch-only -o custom-columns='LAST:.lastTimestamp,EVENTTIME:.eventTime,NS:.involvedObject.namespace,KIND:.involvedObject.kind,NAME:.involvedObject.name,REASON:.reason,MESSAGE:.message' --no-headers 2>&1 |
  grep --line-buffered -E 'demo |Node|NodeClaim' > $OUT/events.log & EVPID=$!

el "starting the in-VPC probe (1 request per second, 5-second timeout)"
probe_start "http://$ALB/"
sleep 60
FIRST=$(aws logs get-log-events --log-group-name /container-atlas/$P --log-stream-name "probe/probe/$(cut -d/ -f3 /tmp/$P.task)" --start-from-head --query 'events[].message' --output text)
echo "$FIRST" | tr '\t' '\n' | grep -q " 200 web-" || { echo "the probe isn't getting answers from the ALB; stopping:"; echo "$FIRST" | head -5; exit 1; }
echo "probe gets answers: $(echo "$FIRST" | tr '\t' '\n' | head -1)"

mark() { echo "$(date -u +%T) $*" >> $OUT/phases.txt; }   # mark start|end <phase>
rollout() {  # rollout <phase>: one rolling restart of web, measured from its start until 30 s after it finishes
  mark start "$1"; kubectl -n demo rollout restart deploy/web >/dev/null
  waitfor 600 kubectl -n demo rollout status deploy/web --timeout=5s || echo "  rollout didn't finish in 10 minutes"
  sleep 30; mark end "$1"
}
: > $OUT/phases.txt
if [ "$ROLLOUTS" = 1 ]; then
  el "rolling restarts of web without a preStop hook (the app exits at once on SIGTERM), three times"
  for i in 1 2 3; do rollout "rollout-no-prestop-$i"; done
  el "adding a 15-second preStop sleep (this rollout replaces hook-less pods, so it isn't counted)"
  kubectl -n demo patch deploy web --type=json -p '[{"op":"add","path":"/spec/template/spec/containers/0/lifecycle","value":{"preStop":{"sleep":{"seconds":15}}}}]' >/dev/null
  waitfor 600 kubectl -n demo rollout status deploy/web --timeout=5s; sleep 30
  el "rolling restarts of web with the preStop hook, three times"
  for i in 1 2 3; do rollout "rollout-prestop-$i"; done
  el "removing the hook again for the consolidation cycles (the incident's app had none; not counted)"
  kubectl -n demo patch deploy web --type=json -p '[{"op":"remove","path":"/spec/template/spec/containers/0/lifecycle"}]' >/dev/null
  waitfor 600 kubectl -n demo rollout status deploy/web --timeout=5s; sleep 30
else
  el "skipping rollout measurements (ROLLOUTS=0); the fresh app has no preStop hook"
fi

for c in $(seq 1 $CYCLES); do
  el "cycle $c: add a 3.2 vCPU filler, then spread the web pods again"
  kubectl apply -f - >/dev/null <<'YAML'
apiVersion: apps/v1
kind: Deployment
metadata: { name: filler, namespace: demo }
spec:
  replicas: 2
  selector: { matchLabels: { app: filler } }
  template:
    metadata: { labels: { app: filler } }
    spec:
      nodeSelector: { atlas.container-atlas.io/pool: consolidation }
      containers: [{ name: pause, image: public.ecr.aws/eks-distro/kubernetes/pause:3.9, resources: { requests: { cpu: "1600m", memory: 64Mi } } }]
YAML
  waitfor 900 kubectl -n demo rollout status deploy/filler --timeout=5s || echo "  filler not running after 15 minutes"
  echo "  [$(date -u +%T)] rollout restart of web to spread it again (not counted as consolidation)"
  kubectl -n demo rollout restart deploy/web >/dev/null; waitfor 600 kubectl -n demo rollout status deploy/web --timeout=5s
  sleep 60
  echo "  nodes:"; kubectl get nodes -o custom-columns='NAME:.metadata.name,TYPE:.metadata.labels.node\.kubernetes\.io/instance-type,CPU:.status.allocatable.cpu' --no-headers | sed 's/^/    /'
  echo "  web pods:"; kubectl -n demo get pods -l app=web -o custom-columns='POD:.metadata.name,NODE:.spec.nodeName,IP:.status.podIP' --no-headers | sed 's/^/    /'
  el "cycle $c: delete the filler; watch 10 minutes for consolidation"
  mark start "consolidation-$c"; kubectl -n demo delete deploy filler --wait=false >/dev/null
  sleep 600; mark end "consolidation-$c"
  echo "  nodes now:"; kubectl get nodes -o custom-columns='NAME:.metadata.name,TYPE:.metadata.labels.node\.kubernetes\.io/instance-type' --no-headers | sed 's/^/    /'
  echo "  web pods now:"; kubectl -n demo get pods -l app=web -o custom-columns='POD:.metadata.name,NODE:.spec.nodeName' --no-headers | sed 's/^/    /'
done

el "stopping the probe"
probe_stop
kill $EVPID 2>/dev/null; EVPID=
el "requests per phase (from $OUT/probe.log and $OUT/phases.txt)"
python3 -I - $OUT/phases.txt $OUT/probe.log <<'PY2' | tee $OUT/summary.txt
import sys, collections
phases, start = [], {}
for line in open(sys.argv[1]):
    t, what, name = line.split()
    if what == "start": start[name] = t
    else: phases.append((name, start.pop(name), t))
import re
reqs = [l.split() for l in open(sys.argv[2]) if re.match(r"\d\d:\d\d:\d\d ", l)]
print(f"{'phase':26} {'from':8} {'to':8} {'requests':>8} {'not 200':>7}  details")
for name, a, b in phases:
    inside = [r for r in reqs if a <= r[0] <= b]
    bad = [r for r in inside if r[1] != "200"]
    kinds = collections.Counter(r[1] for r in bad)
    print(f"{name:26} {a:8} {b:8} {len(inside):8} {len(bad):7}  {', '.join(f'{k}: {v}' for k, v in kinds.items())}")
print(f"whole run: {len(reqs)} requests, {sum(r[1] != '200' for r in reqs)} not HTTP 200")
PY2
el "events (from $OUT/events.log)"
cat $OUT/events.log
el "done; cleanup runs on exit"

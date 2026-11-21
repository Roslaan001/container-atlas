#!/usr/bin/env bash
# Tests claims about Amazon EKS Auto Mode on a real cluster:
#   1. Auto Mode works with authentication mode API_AND_CONFIG_MAP (not only API).
#   2. Karpenter's EC2NodeClass and karpenter.k8s.aws/* label keys on Auto Mode: what is refused, what is ignored.
#   3. A custom NodeClass whose node role has no EKS access entry: do nodes join? Then add the access entry.
#   4. Installing the EBS CSI driver and CoreDNS as EKS add-ons on an Auto Mode cluster: conflict or coexistence?
# It also records the default NodeClass (including its disk size) and what Auto Mode runs in kube-system.
#
# COST: about US$0.50-0.80. An EKS cluster (US$0.10/h) for about 1.5 hours, a few small Graviton nodes for
# minutes at a time, a VPC with an internet gateway (no NAT gateway, no load balancer) and public IPv4 addresses.
# Everything is deleted at the end, including on failure, and checked afterwards.
#
# Needs: AWS CLI v2, kubectl, python3. Uses AWS_REGION (default eu-west-2). Run alone: it needs EC2 vCPU quota.
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-auto-evidence; CLUSTER=atlas-auto-evidence
KUBECONFIG=$(mktemp); export KUBECONFIG
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
t0=$(date +%s); el() { echo; echo "[$(date -u +%T) +$(( ($(date +%s) - t0) / 60 ))m] $*"; }
out() { aws cloudformation describe-stacks --stack-name $STACK --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }
# waitfor <seconds> <command…>: re-run the command every 15 s until it succeeds or time runs out.
waitfor() { local end=$(( $(date +%s) + $1 )); shift; until "$@" >/dev/null 2>&1; do [ "$(date +%s)" -ge $end ] && return 1; sleep 15; done; }

cleanup() {
  el "cleanup"
  if aws eks describe-cluster --name $CLUSTER >/dev/null 2>&1; then
    aws eks update-kubeconfig --name $CLUSTER >/dev/null 2>&1
    kubectl delete deployment --all -n default --wait=false >/dev/null 2>&1
    kubectl delete pvc --all -n default --wait=false >/dev/null 2>&1
    kubectl delete nodepool wrongkey rightkey customrole --ignore-not-found --wait=false >/dev/null 2>&1
    for a in $(aws eks list-addons --cluster-name $CLUSTER --query 'addons[]' --output text 2>/dev/null); do
      aws eks delete-addon --cluster-name $CLUSTER --addon-name "$a" >/dev/null && echo "deleting add-on $a"
    done
    sleep 60
  fi
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted" || echo "STACK DELETE FAILED: check the stack's events"
  echo "-- left behind (each should be empty)"
  echo "cluster: $(aws eks describe-cluster --name $CLUSTER --query cluster.status --output text 2>/dev/null)"
  echo "instances: $(aws ec2 describe-instances --include-managed-resources --filters Name=tag:eks:eks-cluster-name,Values=$CLUSTER Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
  echo "volumes: $(aws ec2 describe-volumes --include-managed-resources --filters Name=tag:eks:eks-cluster-name,Values=$CLUSTER --query 'Volumes[].VolumeId' --output text)"
  echo "VPC: $(aws ec2 describe-vpcs --filters Name=tag:lab,Values=eks-auto-mode --query 'Vpcs[].VpcId' --output text)"
}
trap cleanup EXIT

# A Deployment pinned to one NodePool, tolerating its taint. deploy <name> <nodepool> [arch]
deploy() {
  kubectl apply -f - >/dev/null <<YAML
apiVersion: apps/v1
kind: Deployment
metadata: { name: $1 }
spec:
  replicas: 1
  selector: { matchLabels: { app: $1 } }
  template:
    metadata: { labels: { app: $1 } }
    spec:
      nodeSelector: { karpenter.sh/nodepool: $2 }
      tolerations: [{ key: evidence, operator: Exists, effect: NoSchedule }]
      containers:
        - name: app
          image: public.ecr.aws/docker/library/busybox:stable
          command: [sleep, infinity]
          resources: { requests: { cpu: 250m, memory: 128Mi } }
YAML
}
# A NodePool on a NodeClass with one requirement. nodepool <name> <nodeclass> <requirement key> <values>
nodepool() {
  kubectl apply -f - <<YAML
apiVersion: karpenter.sh/v1
kind: NodePool
metadata: { name: $1 }
spec:
  limits: { cpu: "4" }
  disruption: { consolidateAfter: 30s }
  template:
    spec:
      nodeClassRef: { group: eks.amazonaws.com, kind: NodeClass, name: $2 }
      taints: [{ key: evidence, value: "$1", effect: NoSchedule }]
      requirements:
        - { key: $3, operator: In, values: [$4] }
        - { key: karpenter.sh/capacity-type, operator: In, values: [on-demand] }
YAML
}
show_pool() {  # show_pool <nodepool> <deployment>
  echo "-- NodePool $1 conditions"
  kubectl get nodepool "$1" -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason} {.message}{"\n"}{end}'
  echo "-- NodeClaims"
  kubectl get nodeclaims -l karpenter.sh/nodepool="$1" -o custom-columns=NAME:.metadata.name,TYPE:.metadata.labels.node\\.kubernetes\\.io/instance-type,READY:.status.conditions[?\(@.type==\"Ready\"\)].status,NODE:.status.nodeName 2>&1
  echo "-- pod"
  kubectl get pods -l app="$2" -o wide --no-headers 2>&1 | awk '{print $1, $3, $7}'
  kubectl get events --field-selector involvedObject.kind=Pod --sort-by=.lastTimestamp 2>/dev/null | grep "$2" | tail -3 | cut -c1-220
}

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1), kubectl $(kubectl version --client -o json | python3 -I -c 'import json,sys; print(json.load(sys.stdin)["clientVersion"]["gitVersion"])')"
el "creating the stack: VPC, roles, Auto Mode cluster with authentication mode API_AND_CONFIG_MAP (about 12 minutes)"
aws cloudformation deploy --stack-name $STACK --template-file stack.yaml --capabilities CAPABILITY_IAM \
  --tags project=container-atlas lab=eks-auto-mode >/dev/null || { echo "stack failed"; exit 1; }
aws eks update-kubeconfig --name $CLUSTER >/dev/null
aws eks describe-cluster --name $CLUSTER --query 'cluster.{version:version,platform:platformVersion,auth:accessConfig.authenticationMode,compute:computeConfig.enabled,storage:storageConfig.blockStorage.enabled}' --output json

el "test 1: do nodes join with API_AND_CONFIG_MAP? A pod on the built-in general-purpose NodePool"
kubectl create deployment first --image=public.ecr.aws/docker/library/busybox:stable -- sleep infinity >/dev/null
waitfor 600 kubectl rollout status deploy/first --timeout=5s && echo "pod Running" || echo "pod NOT running after 10 minutes"
kubectl get nodes -L node.kubernetes.io/instance-type,karpenter.sh/nodepool --no-headers
echo "-- access entries EKS created"
for p in $(aws eks list-access-entries --cluster-name $CLUSTER --query 'accessEntries[]' --output text); do
  aws eks describe-access-entry --cluster-name $CLUSTER --principal-arn "$p" --query 'accessEntry.[type,principalArn]' --output text
  aws eks list-associated-access-policies --cluster-name $CLUSTER --principal-arn "$p" --query 'associatedAccessPolicies[].policyArn' --output text
done
echo "-- kube-system on an Auto Mode cluster"
kubectl get deploy,daemonset -n kube-system --no-headers 2>&1
echo "-- storage classes"
kubectl get storageclass --no-headers 2>&1
echo "-- the default NodeClass"
kubectl get nodeclass default -o yaml | sed -n '/^spec:/,/^status:/p'
kubectl delete deployment first >/dev/null

el "test 2a: a Karpenter EC2NodeClass (karpenter.k8s.aws/v1)"
kubectl api-resources 2>/dev/null | grep -i -E 'nodeclass|nodepool|nodeclaim'
kubectl apply -f - <<'YAML'
apiVersion: karpenter.k8s.aws/v1
kind: EC2NodeClass
metadata: { name: from-karpenter }
spec:
  role: some-role
  amiSelectorTerms: [{ alias: al2023@latest }]
  subnetSelectorTerms: [{ tags: { karpenter.sh/discovery: demo } }]
  securityGroupSelectorTerms: [{ tags: { karpenter.sh/discovery: demo } }]
YAML
echo "(exit code $?)"

el "test 2b: NodePool requiring karpenter.k8s.aws/instance-family=m7g (Karpenter's key)"
nodepool wrongkey default karpenter.k8s.aws/instance-family m7g
echo "(exit code $?)"
deploy wrongkey wrongkey
sleep 240; show_pool wrongkey wrongkey

el "test 2c: the same NodePool with eks.amazonaws.com/instance-family=m7g (Auto Mode's key)"
kubectl delete deployment wrongkey >/dev/null; kubectl delete nodepool wrongkey --ignore-not-found >/dev/null
nodepool rightkey default eks.amazonaws.com/instance-family m7g
deploy rightkey rightkey
waitfor 480 kubectl rollout status deploy/rightkey --timeout=5s && echo "pod Running" || echo "pod NOT running after 8 minutes"
show_pool rightkey rightkey
kubectl delete deployment rightkey >/dev/null; kubectl delete nodepool rightkey >/dev/null

el "test 3: a NodeClass whose node role has no access entry"
CUSTOM_ROLE=$(out CustomNodeRoleName); CUSTOM_ARN=$(out CustomNodeRoleArn)
kubectl get nodeclass default -o json | python3 -I -c '
import json, sys
nc = json.load(sys.stdin)
print(json.dumps({"apiVersion": nc["apiVersion"], "kind": nc["kind"], "metadata": {"name": "customrole"},
                  "spec": {**nc["spec"], "role": sys.argv[1]}}))' "$CUSTOM_ROLE" | kubectl apply -f -
sleep 30
echo "-- NodeClass customrole conditions"
kubectl get nodeclass customrole -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason} {.message}{"\n"}{end}'
nodepool customrole customrole eks.amazonaws.com/instance-category m >/dev/null
deploy customrole customrole
sleep 360; show_pool customrole customrole
echo "-- EC2 instances for this NodePool"
aws ec2 describe-instances --include-managed-resources --filters Name=tag:karpenter.sh/nodepool,Values=customrole \
  --query 'Reservations[].Instances[].[InstanceId,InstanceType,State.Name,LaunchTime]' --output text
echo "-- NodeClass customrole conditions now"
kubectl get nodeclass customrole -o jsonpath='{range .status.conditions[*]}{.type}={.status} {.reason} {.message}{"\n"}{end}'

el "test 3b: add an EC2 access entry with AmazonEKSAutoNodePolicy for that role"
aws eks create-access-entry --cluster-name $CLUSTER --principal-arn "$CUSTOM_ARN" --type EC2 --query 'accessEntry.type' --output text
aws eks associate-access-policy --cluster-name $CLUSTER --principal-arn "$CUSTOM_ARN" \
  --policy-arn arn:aws:eks::aws:cluster-access-policy/AmazonEKSAutoNodePolicy --access-scope type=cluster --query 'associatedAccessPolicy.policyArn' --output text
fixed=$(date +%s)
if waitfor 900 kubectl rollout status deploy/customrole --timeout=5s; then echo "pod Running $(( $(date +%s) - fixed )) s after the access entry was added"
else echo "pod NOT running 15 minutes after the access entry was added"; fi
show_pool customrole customrole
kubectl delete deployment customrole >/dev/null; kubectl delete nodepool customrole >/dev/null

el "test 4: EKS add-ons on an Auto Mode cluster"
VER=$(aws eks describe-cluster --name $CLUSTER --query cluster.version --output text)
for a in aws-ebs-csi-driver coredns; do
  v=$(aws eks describe-addon-versions --addon-name $a --kubernetes-version "$VER" --query 'addons[0].addonVersions[0].addonVersion' --output text)
  echo "-- creating add-on $a ($v)"
  aws eks create-addon --cluster-name $CLUSTER --addon-name $a --addon-version "$v" --query 'addon.status' --output text
done
sleep 30
for a in aws-ebs-csi-driver coredns; do
  waitfor 600 sh -c "aws eks describe-addon --cluster-name $CLUSTER --addon-name $a --query addon.status --output text | grep -q -E 'ACTIVE|DEGRADED|CREATE_FAILED'"
  aws eks describe-addon --cluster-name $CLUSTER --addon-name $a --query 'addon.{name:addonName,status:status,issues:health.issues}' --output json
done
echo "-- kube-system now"
kubectl get deploy,daemonset -n kube-system --no-headers 2>&1
kubectl get pods -n kube-system -o wide --no-headers 2>&1 | awk '{print $1, $2, $3, $7}'
echo "-- storage classes and CSI drivers now"
kubectl get storageclass --no-headers 2>&1; kubectl get csidrivers --no-headers 2>&1
echo "-- does Auto Mode's own block storage still work? A gp3 volume through ebs.csi.eks.amazonaws.com"
kubectl apply -f - >/dev/null <<'YAML'
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata: { name: auto-ebs }
provisioner: ebs.csi.eks.amazonaws.com
volumeBindingMode: WaitForFirstConsumer
parameters: { type: gp3 }
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata: { name: data }
spec: { accessModes: [ReadWriteOnce], storageClassName: auto-ebs, resources: { requests: { storage: 1Gi } } }
---
apiVersion: apps/v1
kind: Deployment
metadata: { name: withvolume }
spec:
  replicas: 1
  selector: { matchLabels: { app: withvolume } }
  template:
    metadata: { labels: { app: withvolume } }
    spec:
      containers:
        - { name: app, image: public.ecr.aws/docker/library/busybox:stable, command: [sleep, infinity], volumeMounts: [{ name: d, mountPath: /data }] }
      volumes: [{ name: d, persistentVolumeClaim: { claimName: data } }]
YAML
waitfor 600 kubectl rollout status deploy/withvolume --timeout=5s && echo "pod with volume Running" || echo "pod with volume NOT running after 10 minutes"
kubectl get pvc data --no-headers 2>&1
kubectl get events --sort-by=.lastTimestamp 2>/dev/null | grep -i -E 'withvolume|data|provision' | tail -5 | cut -c1-220
kubectl delete deployment withvolume >/dev/null; kubectl delete pvc data >/dev/null; kubectl delete storageclass auto-ebs >/dev/null
el "done; cleanup runs on exit"

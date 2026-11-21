#!/usr/bin/env bash
# On the EC2 launch type, which memory setting decides how many tasks fit on an instance? Registers three task
# definitions and places tasks one at a time on a single t3.small container instance until ECS refuses:
#   A: container memoryReservation 256 MiB, no hard limit
#   B: memoryReservation 256 MiB and a hard memory limit of 1024 MiB
#   C: hard memory limit of 1024 MiB only
# Bridge networking, so the instance's network interface limit doesn't cap the count.
#
# COST: about US$0.02. A t3.small (about US$0.024/h) for about 20 minutes and its public IPv4 address; no load
# balancer, no NAT gateway. Everything is deleted at the end, including on failure.
# Needs: AWS CLI v2. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
cd "$(dirname "$0")"
export AWS_REGION=${AWS_REGION:-eu-west-2}
STACK=atlas-mem-ec2; CLUSTER=atlas-mem-ec2
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
el() { echo; echo "[$(date -u +%T)] $*"; }
cleanup() {
  el "cleanup"
  for t in $(aws ecs list-tasks --cluster $CLUSTER --query 'taskArns[]' --output text 2>/dev/null); do aws ecs stop-task --cluster $CLUSTER --task "$t" >/dev/null; done
  for f in atlas-mem-ec2-a atlas-mem-ec2-b atlas-mem-ec2-c; do
    for arn in $(aws ecs list-task-definitions --family-prefix $f --query 'taskDefinitionArns[]' --output text 2>/dev/null); do
      aws ecs deregister-task-definition --task-definition "$arn" >/dev/null; aws ecs delete-task-definitions --task-definitions "$arn" >/dev/null
    done
  done
  aws cloudformation delete-stack --stack-name $STACK
  aws cloudformation wait stack-delete-complete --stack-name $STACK && echo "stack $STACK deleted" || echo "STACK DELETE FAILED"
  echo "instances left: $(aws ec2 describe-instances --filters Name=tag:Name,Values=atlas-mem-ec2 Name=instance-state-name,Values=pending,running,stopping,stopped --query 'Reservations[].Instances[].InstanceId' --output text)"
}
trap cleanup EXIT

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1)"
aws cloudformation deploy --stack-name $STACK --template-file ec2-stack.yaml --capabilities CAPABILITY_IAM --tags project=container-atlas >/dev/null || { echo "stack failed"; exit 1; }
for _ in $(seq 1 40); do [ "$(aws ecs list-container-instances --cluster $CLUSTER --query 'length(containerInstanceArns)')" -ge 1 ] && break; sleep 15; done
CI=$(aws ecs list-container-instances --cluster $CLUSTER --query 'containerInstanceArns[0]' --output text)
mem() { aws ecs describe-container-instances --cluster $CLUSTER --container-instances "$CI" --query "containerInstances[0].$1Resources[?name=='MEMORY'].integerValue | [0]" --output text; }
echo "container instance: t3.small, registered memory $(mem registered) MiB, remaining $(mem remaining) MiB"

# register <family> <container memory JSON fragment>
register() {
  aws ecs register-task-definition --family "$1" --requires-compatibilities EC2 --network-mode bridge \
    --tags key=project,value=container-atlas \
    --container-definitions "[{\"name\":\"app\",\"image\":\"public.ecr.aws/docker/library/busybox:stable\",\"essential\":true,\"command\":[\"sleep\",\"3600\"],$2}]" \
    --query 'taskDefinition.taskDefinitionArn' --output text >/dev/null
}
register atlas-mem-ec2-a '"memoryReservation":256'
register atlas-mem-ec2-b '"memoryReservation":256,"memory":1024'
register atlas-mem-ec2-c '"memory":1024'

# fill <family> <label>: place tasks one at a time until ECS refuses, then stop them all
fill() {
  local n=0 out reason
  for _ in $(seq 1 12); do
    out=$(aws ecs run-task --cluster $CLUSTER --launch-type EC2 --task-definition "$1" --count 1 \
      --query '{placed: length(tasks), reason: failures[0].reason}' --output text)
    read -r placed reason <<< "$out"
    if [ "$placed" = 1 ]; then n=$((n + 1)); else break; fi
  done
  echo "$2: $n tasks placed; the next was refused with: ${reason:-none}. Remaining memory: $(mem remaining) MiB"
  for t in $(aws ecs list-tasks --cluster $CLUSTER --family "$1" --query 'taskArns[]' --output text); do aws ecs stop-task --cluster $CLUSTER --task "$t" >/dev/null; done
  sleep 20
  for _ in $(seq 1 20); do [ "$(aws ecs list-tasks --cluster $CLUSTER --query 'length(taskArns)')" = 0 ] && break; sleep 10; done
}
el "placing tasks one at a time until the instance is full"
fill atlas-mem-ec2-a "A  memoryReservation 256, no hard limit"
fill atlas-mem-ec2-b "B  memoryReservation 256 + memory 1024"
fill atlas-mem-ec2-c "C  memory 1024 only                    "
el "done; cleanup runs on exit"

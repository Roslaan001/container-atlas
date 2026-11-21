#!/usr/bin/env bash
# Applies an ECR lifecycle policy for real and waits for ECR to act on it. reproduce.sh only previews;
# AWS says a policy takes effect within 24 hours of being set, so this runs in three steps:
#
#   ./apply.sh start     # create the repository, push the same 11 images as reproduce.sh, set the policy
#   ./apply.sh check     # list what's left and compare it with what the preview predicted
#   ./apply.sh cleanup   # delete the repository
#
# COST: under US$0.01. Eleven images of a few bytes each, stored for up to a day.
# Needs: AWS CLI v2, Podman or Docker. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
REPO=atlas-lifecycle-apply
STATE=$(dirname "$0")/.apply.state
POLICY='{"rules":[
  {"rulePriority":1,"description":"Untagged: keep the newest 1","selection":{"tagStatus":"untagged","countType":"imageCountMoreThan","countNumber":1},"action":{"type":"expire"}},
  {"rulePriority":2,"description":"PR builds: keep the newest 1","selection":{"tagStatus":"tagged","tagPrefixList":["pr-"],"countType":"imageCountMoreThan","countNumber":1},"action":{"type":"expire"}},
  {"rulePriority":3,"description":"Releases: keep the newest 3","selection":{"tagStatus":"tagged","tagPrefixList":["v"],"countType":"imageCountMoreThan","countNumber":3},"action":{"type":"expire"}}]}'
images() {
  aws ecr describe-images --repository-name $REPO \
    --query 'sort_by(imageDetails,&imagePushedAt)[].[imageTags[0] || `(untagged)`]' --output text | tr '\n' ' '
  echo
}

case "${1:-}" in
start)
  ENGINE=$(command -v podman || command -v docker)
  ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
  REGISTRY=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
  WORK=$(mktemp -d); trap 'rm -rf "$WORK"' EXIT
  aws ecr create-repository --repository-name $REPO --tags Key=project,Value=container-atlas >/dev/null
  aws ecr get-login-password | $ENGINE login --username AWS --password-stdin "$REGISTRY" >/dev/null
  push() {
    echo "$1 $(date +%s%N)" > "$WORK/version"
    printf 'FROM scratch\nCOPY version /version\n' > "$WORK/Containerfile"
    $ENGINE build -q -t "$REGISTRY/$REPO:$1" -f "$WORK/Containerfile" "$WORK" >/dev/null
    $ENGINE push -q "$REGISTRY/$REPO:$1" >/dev/null
    sleep 2
  }
  for t in v1 v2 v3 pr-101 v4 pr-102 v5 pr-103 v6; do push $t; done
  push pr-103; push pr-103
  echo "== $(date -u +%FT%TZ) $AWS_REGION: pushed 11 images (oldest first)"
  images
  aws ecr start-lifecycle-policy-preview --repository-name $REPO --lifecycle-policy-text "$POLICY" >/dev/null
  until [ "$(aws ecr get-lifecycle-policy-preview --repository-name $REPO --query status --output text)" != IN_PROGRESS ]; do sleep 2; done
  echo "== The preview predicts these expire:"
  aws ecr get-lifecycle-policy-preview --repository-name $REPO \
    --query 'sort_by(previewResults,&imagePushedAt)[].[imageTags[0] || `(untagged)`]' --output text | tr '\n' ' '
  echo
  aws ecr put-lifecycle-policy --repository-name $REPO --lifecycle-policy-text "$POLICY" >/dev/null
  echo "STARTED=$(date -u +%s)" > "$STATE"
  echo "== $(date -u +%FT%TZ) policy set (keep 3 releases, 1 PR build, 1 untagged image)"
  ;;
check)
  . "$STATE"
  echo "== $(date -u +%FT%TZ) $(( ($(date -u +%s) - STARTED) / 60 )) minutes after the policy was set, the repository holds:"
  images
  ;;
cleanup)
  aws ecr delete-repository --repository-name $REPO --force >/dev/null && echo "deleted $REPO"
  rm -f "$STATE"
  ;;
*) echo "usage: $0 start|check|cleanup" >&2; exit 2 ;;
esac

#!/usr/bin/env bash
# Previews Amazon ECR lifecycle policies against a repository of releases, pull-request builds and
# untagged images, to show which images each policy would expire.
#
# COST: under US$0.01. Eleven images of a few bytes each, stored for a few minutes, in a repository that's
# deleted at the end, including on failure. Previews don't delete anything.
# Needs: AWS CLI v2, Podman or Docker. Uses AWS_REGION (default eu-west-2).
set -euo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
REPO=atlas-lifecycle-test
ENGINE=$(command -v podman || command -v docker)
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
WORK=$(mktemp -d)
mask() { sed -E "s/$ACCOUNT/111122223333/g"; }
cleanup() {
  echo "== cleanup"
  aws ecr delete-repository --repository-name $REPO --force >/dev/null 2>&1 && echo "deleted $REPO" || true
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "== $(date -u +%FT%TZ) $AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1), $($ENGINE --version)"
aws ecr create-repository --repository-name $REPO --query repository.repositoryUri --output text | mask
aws ecr get-login-password | $ENGINE login --username AWS --password-stdin "$REGISTRY" >/dev/null

# Each image is FROM scratch with one unique file, so every push is a distinct image of a few bytes.
push() {
  local tag=$1
  echo "$tag $(date +%s%N)" > "$WORK/version"
  printf 'FROM scratch\nCOPY version /version\n' > "$WORK/Containerfile"
  $ENGINE build -q -t "$REGISTRY/$REPO:$tag" -f "$WORK/Containerfile" "$WORK" >/dev/null
  $ENGINE push -q "$REGISTRY/$REPO:$tag" >/dev/null
  echo "pushed $tag"
  sleep 2   # imagePushedAt has one-second resolution; keep the order unambiguous
}
for t in v1 v2 v3 pr-101 v4 pr-102 v5 pr-103 v6; do push $t; done
# Pushing a new image under an existing tag leaves the previous image untagged.
push pr-103; push pr-103

echo "== Repository contents (oldest first)"
aws ecr describe-images --repository-name $REPO \
  --query 'sort_by(imageDetails,&imagePushedAt)[].[imageTags[0] || `(untagged)`, imageSizeInBytes]' --output text

preview() {
  local name=$1 policy=$2
  echo "== Preview: $name"
  aws ecr start-lifecycle-policy-preview --repository-name $REPO --lifecycle-policy-text "$policy" >/dev/null
  for _ in $(seq 1 30); do
    status=$(aws ecr get-lifecycle-policy-preview --repository-name $REPO --query status --output text)
    [ "$status" = IN_PROGRESS ] || break
    sleep 2
  done
  echo "status: $status"
  aws ecr get-lifecycle-policy-preview --repository-name $REPO \
    --query 'sort_by(previewResults,&imagePushedAt)[].[imageTags[0] || `(untagged)`, appliedRulePriority, action.type]' --output text
  aws ecr get-lifecycle-policy-preview --repository-name $REPO --query 'summary' --output json
}

preview "keep 3 releases, 1 PR build, 1 untagged image" '{"rules":[
  {"rulePriority":1,"description":"Untagged: keep the newest 1","selection":{"tagStatus":"untagged","countType":"imageCountMoreThan","countNumber":1},"action":{"type":"expire"}},
  {"rulePriority":2,"description":"PR builds: keep the newest 1","selection":{"tagStatus":"tagged","tagPrefixList":["pr-"],"countType":"imageCountMoreThan","countNumber":1},"action":{"type":"expire"}},
  {"rulePriority":3,"description":"Releases: keep the newest 3","selection":{"tagStatus":"tagged","tagPrefixList":["v"],"countType":"imageCountMoreThan","countNumber":3},"action":{"type":"expire"}}]}'

preview "keep the newest 5 of anything" '{"rules":[
  {"rulePriority":1,"description":"Keep the newest 5 images","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":5},"action":{"type":"expire"}}]}'

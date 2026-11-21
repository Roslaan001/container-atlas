#!/usr/bin/env bash
# Tests ECR tag immutability on a private repository: a second push of an existing tag to an IMMUTABLE repository,
# and the same with an exclusion filter (IMMUTABLE_WITH_EXCLUSION) that keeps `latest` and `dev-*` mutable.
#
# COST: under US$0.01. A few images of a few bytes, in two repositories deleted at the end, including on failure.
# Needs: AWS CLI v2, Podman or Docker. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
ENGINE=$(command -v podman || command -v docker)
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
WORK=$(mktemp -d)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
cleanup() {
  echo "== cleanup"
  for r in atlas-immutable atlas-immutable-excl; do aws ecr delete-repository --repository-name $r --force >/dev/null 2>&1 && echo "deleted $r"; done
  rm -rf "$WORK"
}
trap cleanup EXIT

echo "== $(date -u +%FT%TZ) $AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1), $($ENGINE --version)"
aws ecr get-login-password | $ENGINE login --username AWS --password-stdin "$REGISTRY" >/dev/null
# push <repo> <tag>: a distinct image of a few bytes each time
push() {
  echo "$2 $(date +%s%N)" > "$WORK/version"
  printf 'FROM scratch\nCOPY version /version\n' > "$WORK/Containerfile"
  $ENGINE build -q -t "$REGISTRY/$1:$2" -f "$WORK/Containerfile" "$WORK" >/dev/null
  if out=$($ENGINE push "$REGISTRY/$1:$2" 2>&1); then echo "push $1:$2: ok"; else echo "push $1:$2: FAILED"; echo "$out" | tail -2 | sed 's/^/    /'; fi
}
tags() { aws ecr describe-images --repository-name "$1" --query 'sort_by(imageDetails,&imagePushedAt)[].[imageTags[0] || `(untagged)`, imageDigest]' --output text | awk '{print "    " $1, substr($2, 1, 19)}'; }

echo "== IMMUTABLE"
aws ecr create-repository --repository-name atlas-immutable --image-tag-mutability IMMUTABLE \
  --tags Key=project,Value=container-atlas --query 'repository.imageTagMutability' --output text
push atlas-immutable 1.0.0
push atlas-immutable 1.0.0
push atlas-immutable latest
push atlas-immutable latest
echo "  the second push, through the API instead of the registry:"
aws ecr put-image --repository-name atlas-immutable --image-tag 1.0.0 \
  --image-manifest "$(aws ecr batch-get-image --repository-name atlas-immutable --image-ids imageTag=latest --query 'images[0].imageManifest' --output text)" 2>&1 | tail -1
echo "  images:"; tags atlas-immutable

echo "== IMMUTABLE_WITH_EXCLUSION (latest and dev-* stay mutable)"
aws ecr create-repository --repository-name atlas-immutable-excl --image-tag-mutability IMMUTABLE_WITH_EXCLUSION \
  --image-tag-mutability-exclusion-filters filterType=WILDCARD,filter=latest filterType=WILDCARD,filter='dev-*' \
  --tags Key=project,Value=container-atlas --query 'repository.[imageTagMutability, imageTagMutabilityExclusionFilters]' --output json
push atlas-immutable-excl 1.0.0
push atlas-immutable-excl 1.0.0
push atlas-immutable-excl latest
push atlas-immutable-excl latest
push atlas-immutable-excl dev-42
push atlas-immutable-excl dev-42
echo "  images:"; tags atlas-immutable-excl

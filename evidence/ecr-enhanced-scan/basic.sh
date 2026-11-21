#!/usr/bin/env bash
# The basic-scanning half of the comparison, on its own: the same image as reproduce.sh, pushed to a repository with
# basic scan on push, polled until the scan finishes. Run it while the registry uses BASIC scanning (reproduce.sh
# restores that at the end). The first attempt inside reproduce.sh used `aws ecr wait image-scan-complete`, which
# gave up at once with ScanNotFoundException because the scan hadn't been registered yet.
#
# COST: nothing for basic scanning; one small repository, deleted at the end.
# Needs: AWS CLI v2, Podman or Docker. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
ENGINE=$(command -v podman || command -v docker)
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
REPO=atlas-basic-scan
WORK=$(mktemp -d)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
trap 'aws ecr delete-repository --repository-name $REPO --force >/dev/null 2>&1 && echo "deleted $REPO"; $ENGINE rmi -f atlas-scan-image "$REGISTRY/$REPO:v1" >/dev/null 2>&1; rm -rf "$WORK"' EXIT

echo "== $(date -u +%FT%TZ) $AWS_REGION; registry scanning: $(aws ecr get-registry-scanning-configuration --query 'scanningConfiguration.scanType' --output text)"
cat > "$WORK/Containerfile" <<'EOF'
FROM docker.io/library/python:3.13-slim
RUN pip install --no-cache-dir --no-deps django==2.2 requests==2.19.1 urllib3==1.24.1
CMD ["python", "-c", "import django, requests, urllib3; print(django.__version__, requests.__version__, urllib3.__version__)"]
EOF
$ENGINE build -q -t atlas-scan-image -f "$WORK/Containerfile" "$WORK" >/dev/null
aws ecr get-login-password | $ENGINE login --username AWS --password-stdin "$REGISTRY" >/dev/null
aws ecr create-repository --repository-name $REPO --image-scanning-configuration scanOnPush=true --tags Key=project,Value=container-atlas --query 'repository.repositoryName' --output text
$ENGINE tag atlas-scan-image "$REGISTRY/$REPO:v1"; $ENGINE push -q "$REGISTRY/$REPO:v1" >/dev/null && echo "pushed $(date -u +%T)"
for _ in $(seq 1 60); do
  st=$(aws ecr describe-image-scan-findings --repository-name $REPO --image-id imageTag=v1 --query 'imageScanStatus.status' --output text 2>/dev/null)
  [ "$st" = COMPLETE ] || [ "$st" = FAILED ] && break
  sleep 10
done
echo "scan status: $st ($(date -u +%T))"
aws ecr describe-image-scan-findings --repository-name $REPO --image-id imageTag=v1 --output json > "$WORK/f.json"
python3 -I - "$WORK/f.json" <<'PY'
import collections, json, sys
f = json.load(open(sys.argv[1]))["imageScanFindings"]
print("severity counts:", f.get("findingSeverityCounts", {}))
fs = f.get("findings", [])
pk = collections.Counter(a["value"] for x in fs for a in x.get("attributes", []) if a["key"] == "package_name")
print(f"{len(fs)} findings; packages: {dict(pk.most_common(15))}")
print("findings in django, requests or urllib3:", sum(n for p, n in pk.items() if p.lower() in ("django", "requests", "urllib3", "python-django", "python-urllib3")))
PY

#!/usr/bin/env bash
# Enhanced ECR scanning (basic.sh does the basic half) on an image: Python on a -slim base with old versions of django,
# requests and urllib3 that have published CVEs. Amazon Inspector is turned on for
# ECR only, with an enhanced scan-on-push rule limited to repositories named atlas-scan-*, and the image is pushed. At the end the account is put back exactly as it was found, and that is checked.
#
# COST: about US$0.09 (Inspector's charge for one image's first scan; a new Inspector account may be in its free
# trial). Two small repositories, deleted at the end.
# Needs: AWS CLI v2, Podman or Docker. Uses AWS_REGION (default eu-west-2).
set -uo pipefail
export AWS_REGION=${AWS_REGION:-eu-west-2}
ENGINE=$(command -v podman || command -v docker)
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
WORK=$(mktemp -d)
exec > >(sed -u "s/$ACCOUNT/111122223333/g") 2>&1
el() { echo; echo "[$(date -u +%T)] $*"; }

INSPECTOR_BEFORE=$(aws inspector2 batch-get-account-status --query 'accounts[0].resourceState.ecr.status' --output text)
SCAN_BEFORE=$(aws ecr get-registry-scanning-configuration --query 'scanningConfiguration' --output json)
cleanup() {
  el "cleanup: put the account back as it was"
  for r in atlas-scan-enhanced; do aws ecr delete-repository --repository-name $r --force >/dev/null 2>&1 && echo "deleted $r"; done
  aws ecr put-registry-scanning-configuration --cli-input-json "$(echo "$SCAN_BEFORE" | python3 -I -c '
import json, sys
c = json.load(sys.stdin)
print(json.dumps({"scanType": c["scanType"], "rules": c.get("rules", [])}))')" >/dev/null && echo "registry scanning restored"
  if [ "$INSPECTOR_BEFORE" = DISABLED ]; then
    aws inspector2 disable --resource-types ECR >/dev/null && echo "disabling Inspector for ECR"
    for _ in $(seq 1 40); do [ "$(aws inspector2 batch-get-account-status --query 'accounts[0].resourceState.ecr.status' --output text)" = DISABLED ] && break; sleep 15; done
  fi
  echo "Inspector ECR now: $(aws inspector2 batch-get-account-status --query 'accounts[0].resourceState.ecr.status' --output text) (was $INSPECTOR_BEFORE)"
  echo "registry scanning now: $(aws ecr get-registry-scanning-configuration --query 'scanningConfiguration' --output json | tr -d ' \n') (was $(echo "$SCAN_BEFORE" | tr -d ' \n'))"
  rm -rf "$WORK"
}
trap cleanup EXIT

el "$AWS_REGION, $(aws --version 2>&1 | cut -d' ' -f1), $($ENGINE --version). Before: Inspector ECR $INSPECTOR_BEFORE, registry scanning $(echo "$SCAN_BEFORE" | tr -d ' \n')"
cat > "$WORK/Containerfile" <<'EOF'
FROM docker.io/library/python:3.13-slim
# Old releases with published CVEs, installed without their dependencies so nothing else changes.
RUN pip install --no-cache-dir --no-deps django==2.2 requests==2.19.1 urllib3==1.24.1
CMD ["python", "-c", "import django, requests, urllib3; print(django.__version__, requests.__version__, urllib3.__version__)"]
EOF
$ENGINE build -q -t atlas-scan-image -f "$WORK/Containerfile" "$WORK" >/dev/null
echo "image runs: $($ENGINE run --rm atlas-scan-image)"
aws ecr get-login-password | $ENGINE login --username AWS --password-stdin "$REGISTRY" >/dev/null

# summary <repo>: findings by severity and by package manager / package
summary() {
  aws ecr describe-image-scan-findings --repository-name "$1" --image-id imageTag=v1 --output json > "$WORK/findings.json" 2>&1
  python3 -I - "$WORK/findings.json" <<'PY'
import collections, json, sys
d = json.load(open(sys.argv[1]))
st = d.get("imageScanStatus", {})
f = d.get("imageScanFindings", {})
print("scan status:", st.get("status"), "-", st.get("description", ""))
basic, enh = f.get("findings", []), f.get("enhancedFindings", [])
print("severity counts:", f.get("findingSeverityCounts", {}))
if basic:
    pk = collections.Counter(a["value"] for x in basic for a in x.get("attributes", []) if a["key"] == "package_name")
    print(f"{len(basic)} basic findings; packages: {dict(pk.most_common(12))}")
    print("findings in django/requests/urllib3:", sum(n for p, n in pk.items() if p.lower() in ("django", "requests", "urllib3")))
if enh:
    by = collections.Counter()
    for x in enh:
        for p in x.get("packageVulnerabilityDetails", {}).get("vulnerablePackages", []):
            by[(p.get("packageManager"), p.get("name"))] += 1
    print(f"{len(enh)} enhanced findings; by package manager and package:")
    for (pm, name), n in sorted(by.items(), key=lambda kv: -kv[1])[:15]:
        print(f"  {pm:<10} {name:<24} {n}")
PY
}

el "enhanced scanning: Inspector for ECR, scan on push for atlas-scan-* only"
aws inspector2 enable --resource-types ECR --query 'accounts[0].status' --output text
for _ in $(seq 1 40); do s=$(aws inspector2 batch-get-account-status --query 'accounts[0].resourceState.ecr.status' --output text); [ "$s" = ENABLED ] && break; sleep 15; done
echo "Inspector ECR: $s"
aws ecr put-registry-scanning-configuration --scan-type ENHANCED \
  --rules '[{"scanFrequency":"SCAN_ON_PUSH","repositoryFilters":[{"filter":"atlas-scan-*","filterType":"WILDCARD"}]}]' \
  --query 'registryScanningConfiguration.scanType' --output text
aws ecr create-repository --repository-name atlas-scan-enhanced --tags Key=project,Value=container-atlas --query 'repository.repositoryName' --output text
$ENGINE tag atlas-scan-image "$REGISTRY/atlas-scan-enhanced:v1"; $ENGINE push -q "$REGISTRY/atlas-scan-enhanced:v1" >/dev/null && echo pushed
pushed_at=$(date +%s)
# Findings arrive over several minutes: wait until the count hasn't changed for three checks a minute apart.
prev=-1; same=0
for _ in $(seq 1 30); do
  n=$(aws ecr describe-image-scan-findings --repository-name atlas-scan-enhanced --image-id imageTag=v1 --query 'length(imageScanFindings.enhancedFindings || `[]`)' --output text 2>/dev/null || echo 0)
  echo "  $(( $(date +%s) - pushed_at )) s after the push: $n findings"
  if [ "$n" = "$prev" ] && [ "$n" != 0 ]; then same=$((same + 1)); else same=0; fi
  [ $same -ge 3 ] && break
  prev=$n; sleep 60
done
summary atlas-scan-enhanced
echo "-- the same image in Amazon Inspector's own findings list"
aws inspector2 list-findings --filter-criteria '{"ecrImageRepositoryName":[{"comparison":"EQUALS","value":"atlas-scan-enhanced"}]}' \
  --query 'findings[].[severity,packageVulnerabilityDetails.vulnerablePackages[0].packageManager,packageVulnerabilityDetails.vulnerablePackages[0].name,packageVulnerabilityDetails.vulnerabilityId]' \
  --output text | sort | uniq -c | sort -rn | head -40
$ENGINE rmi -f atlas-scan-image "$REGISTRY/atlas-scan-basic:v1" "$REGISTRY/atlas-scan-enhanced:v1" >/dev/null 2>&1

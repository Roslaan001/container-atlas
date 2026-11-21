#!/usr/bin/env bash
# Builds the four Dockerfiles from content/docs/foundations/dockerfile-optimisation.md three times each, and
# records image size, first-build time, rebuild time after a one-line code change, and the user the image runs as.
# The page doesn't keep its application code; app/main.py here is a minimal Flask app with the same two routes.
#
# Local only, no AWS. Needs Podman (or Docker as "podman") and about 2 GB of disk. Base images are pulled first,
# so the first build measures the build itself, as the page's "warm cache" did.
set -euo pipefail
ENGINE=${ENGINE:-podman}
RUNS=${RUNS:-3}
W=$(mktemp -d); trap 'rm -rf "$W"' EXIT
cd "$W"
mkdir -p app testdata
printf 'flask==3.1.2\ngunicorn==23.0.0\n' > requirements.txt
cat > app/main.py <<'PY'
from flask import Flask
app = Flask(__name__)
@app.get("/healthz")
def healthz():
    return {"status": "ok"}
@app.get("/orders")
def orders():
    return {"orders": []}
PY
head -c 200M /dev/urandom > testdata/fixtures.bin
printf 'testdata/\n.git/\n__pycache__/\n*.pyc\n' > ignore.txt

cat > Dockerfile.naive <<'EOF'
FROM docker.io/library/python:3.13
WORKDIR /srv
COPY . .
RUN pip install -r requirements.txt
CMD ["gunicorn", "-b", "0.0.0.0:8080", "app.main:app"]
EOF
cat > Dockerfile.ordered <<'EOF'
FROM docker.io/library/python:3.13-slim
WORKDIR /srv
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY app/ app/
CMD ["gunicorn", "-b", "0.0.0.0:8080", "app.main:app"]
EOF
cat > Dockerfile.multistage <<'EOF'
FROM docker.io/library/python:3.13-slim AS build
RUN python -m venv /venv
COPY requirements.txt .
RUN /venv/bin/pip install --no-cache-dir -r requirements.txt
FROM docker.io/library/python:3.13-slim
RUN useradd --system --uid 10001 app
COPY --from=build /venv /venv
WORKDIR /srv
COPY app/ app/
USER 10001
ENV PATH=/venv/bin:$PATH
CMD ["gunicorn", "-b", "0.0.0.0:8080", "app.main:app"]
EOF

echo "== $(date -u +%FT%TZ) $($ENGINE --version), $(lscpu | grep 'Model name' | sed 's/.*: *//')"
$ENGINE pull -q docker.io/library/python:3.13 docker.io/library/python:3.13-slim >/dev/null
secs() { local s; s=$(date +%s.%N); "$@" >/dev/null 2>&1; printf '%.1f' "$(echo "$(date +%s.%N) - $s" | bc)"; }
# measure <name> <dockerfile> <use .dockerignore: 0|1>
measure() {
  local name=$1 file=$2 ignore=$3 first rebuild
  if [ "$ignore" = 1 ]; then cp ignore.txt .dockerignore; else rm -f .dockerignore; fi
  for i in $(seq 1 "$RUNS"); do
    $ENGINE rmi -f "atlas-orders:$name" >/dev/null 2>&1 || true
    first=$(secs $ENGINE build -q --no-cache -f "$file" -t "atlas-orders:$name" .)   # every step really runs
    echo "# run $i $(date +%s%N)" >> app/main.py          # the one-line code change
    rebuild=$(secs $ENGINE build -q -f "$file" -t "atlas-orders:$name" .)
    echo "$name run $i: first build ${first} s, rebuild after code change ${rebuild} s"
  done
  echo "$name: size $($ENGINE image inspect "atlas-orders:$name" --format '{{.Size}}' | awk '{printf "%.0f MB", $1/1000000}'), runs as $($ENGINE run --rm "atlas-orders:$name" id | cut -d' ' -f1)"
}
measure naive Dockerfile.naive 0
measure naive-ignore Dockerfile.naive 1
measure ordered Dockerfile.ordered 1
measure multistage Dockerfile.multistage 1
for n in naive naive-ignore ordered multistage; do $ENGINE rmi -f "atlas-orders:$n" >/dev/null 2>&1 || true; done

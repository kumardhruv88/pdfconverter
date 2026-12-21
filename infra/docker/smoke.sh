#!/usr/bin/env bash
# Boots the API image the way Render does (512 MB, injected $PORT) and converts a scan to Word over HTTP.
# Usage: infra/docker/smoke.sh <image>
set -euo pipefail
image=$1 base=http://localhost:9000/api/v1
state="" step="boot"

finish() {
  code=$?
  set +e # the container may already be dead: report whatever we can still get
  if [ $code != 0 ]; then
    # an annotation is readable on GitHub without signing in; the samples are ours, so nothing leaks
    memory=$(docker exec api sh -c 'cat /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.events' 2>&1 | tr '\n' ' ')
    logs=$(docker logs --tail 15 api 2>&1 | tr '\n' '~' | sed 's/%/%25/g; s/~/%0A/g')
    echo "::error title=smoke test failed at: $step::exit $code%0Astate: $state%0Amemory: $memory%0A$logs"
  fi
  docker rm -f api >/dev/null
  exit $code
}
trap finish EXIT

docker run -d --name api --memory 512m --memory-swap 512m -e PORT=9000 -p 9000:9000 \
  -v "$PWD/apps/backend/tests:/app/tests:ro" "$image" >/dev/null
for _ in $(seq 40); do curl -sf localhost:9000/healthz >/dev/null && break; sleep 1; done

step="tools available"
for tool in compress repair protect unlock ocr pdf-to-word pdf-to-excel pdf-to-powerpoint \
  pdf-to-markdown html-to-pdf pdf-to-pdfa redact word-to-pdf excel-to-pdf powerpoint-to-pdf; do
  curl -sf $base/tools | jq -e --arg t "$tool" 'any(.[]; .id == $t and .available)' >/dev/null ||
    { echo "$tool is not available"; exit 1; }
done

step="make sample"
work=$(mktemp -d)
docker exec api python -c "
from pathlib import Path
from tests.engines.samples import scan_pdf
scan_pdf(Path('/tmp/scan.pdf'))"
docker exec api cat /tmp/scan.pdf >"$work/scan.pdf"

step="create job"
job=$(curl -sf -F tool=pdf-to-word -F files=@"$work/scan.pdf" $base/jobs)
url=$base/jobs/$(jq -r .job_id <<<"$job")
auth="X-Job-Token: $(jq -r .job_token <<<"$job")"
step="run job"
for _ in $(seq 120); do
  state=$(curl -sf -H "$auth" "$url")
  case $(jq -r .status <<<"$state") in succeeded) break ;; failed) echo "$state"; exit 1 ;; esac
  sleep 1
done
jq -c '{status, meta, artifacts}' <<<"$state"
step="engine is pdf2docx"
[ "$(jq -r .meta.engine <<<"$state")" = pdf2docx ]
step="document has the text"
curl -sf -H "$auth" "$url/artifacts/scan.docx" -o "$work/scan.docx"
unzip -p "$work/scan.docx" word/document.xml | sed 's/<[^>]*>//g' | tr -d ' ' | grep -qi quarterlyreport
step="no memory kill"
[ "$(docker inspect -f '{{.State.OOMKilled}}' api)" = false ]
echo "smoke test passed, peak memory: $(docker exec api cat /sys/fs/cgroup/memory.peak) bytes"

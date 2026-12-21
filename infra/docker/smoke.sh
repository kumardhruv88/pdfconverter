#!/usr/bin/env bash
# Boots the API image the way Render does (512 MB, injected $PORT) and converts a scan to Word over HTTP.
# Usage: infra/docker/smoke.sh <image>
set -euo pipefail
image=$1 base=http://localhost:9000/api/v1
trap 'code=$?; [ $code = 0 ] || docker logs api; docker rm -f api >/dev/null; exit $code' EXIT

docker run -d --name api --memory 512m --memory-swap 512m -e PORT=9000 -p 9000:9000 \
  -v "$PWD/apps/backend/tests:/app/tests:ro" "$image" >/dev/null
for _ in $(seq 40); do curl -sf localhost:9000/healthz >/dev/null && break; sleep 1; done

for tool in compress repair protect unlock ocr pdf-to-word word-to-pdf excel-to-pdf powerpoint-to-pdf; do
  curl -sf $base/tools | jq -e --arg t "$tool" 'any(.[]; .id == $t and .available)' >/dev/null ||
    { echo "$tool is not available"; exit 1; }
done

work=$(mktemp -d)
docker exec api python -c "
from pathlib import Path
from tests.engines.samples import scan_pdf
scan_pdf(Path('/tmp/scan.pdf'))"
docker exec api cat /tmp/scan.pdf >"$work/scan.pdf"

job=$(curl -sf -F tool=pdf-to-word -F files=@"$work/scan.pdf" $base/jobs)
url=$base/jobs/$(jq -r .job_id <<<"$job")
auth="X-Job-Token: $(jq -r .job_token <<<"$job")"
for _ in $(seq 60); do
  state=$(curl -sf -H "$auth" "$url")
  case $(jq -r .status <<<"$state") in succeeded) break ;; failed) echo "$state"; exit 1 ;; esac
  sleep 1
done
jq -c '{status, meta, artifacts}' <<<"$state"
[ "$(jq -r .meta.engine <<<"$state")" = pdf2docx ]
curl -sf -H "$auth" "$url/artifacts/scan.docx" -o "$work/scan.docx"
unzip -p "$work/scan.docx" word/document.xml | sed 's/<[^>]*>//g' | tr -d ' ' | grep -qi quarterlyreport
[ "$(docker inspect -f '{{.State.OOMKilled}}' api)" = false ]
echo "smoke test passed"

# One image, many roles: api | worker-pdf | worker-office | worker-ocr | worker-ai | mcp
# trixie, not bookworm: bookworm's Ghostscript 10.0 corrupts PDFs that already contain text
FROM python:3.12-slim-trixie

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

# Engines + fonts (metric-compatible with MS core fonts, plus Noto for scripts).
RUN apt-get update && apt-get install -y --no-install-recommends \
      ghostscript qpdf unpaper pngquant tesseract-ocr tesseract-ocr-eng tesseract-ocr-osd \
      tesseract-ocr-hin tesseract-ocr-spa tesseract-ocr-fra tesseract-ocr-deu tesseract-ocr-por \
      tesseract-ocr-ita tesseract-ocr-rus tesseract-ocr-ara tesseract-ocr-chi-sim tesseract-ocr-jpn \
      libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui libreoffice-draw-nogui \
      libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
      fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --uid 10001 --create-home quire && install -d -o quire -g quire /data/jobs
WORKDIR /app
COPY apps/backend/pyproject.toml ./
COPY packages/tool-registry/tools.json /packages/tool-registry/tools.json
# `copyleft` adds pdf2docx (GPL) and PyMuPDF (AGPL). For a permissive-only image build with
# --build-arg EXTRAS=worker,mcp and set QUIRE_ALLOW_COPYLEFT=false (ADR-0002).
ARG EXTRAS=worker,mcp,copyleft
RUN pip install ".[${EXTRAS}]"
COPY apps/backend/app ./app
COPY apps/backend/migrations ./migrations

ENV QUIRE_REGISTRY_PATH=/packages/tool-registry/tools.json QUIRE_DATA_DIR=/data/jobs
USER quire
# Render (and most PaaS) inject $PORT; default 8000 for docker-compose.
EXPOSE 8000
# no access log: it would hold addresses, file names and job tokens (docs/08). No proxy headers: see app/api/limits.py
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --no-access-log --no-proxy-headers"]

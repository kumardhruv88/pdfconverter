# One image, many roles: api | worker-pdf | worker-office | worker-ocr | worker-ai | mcp
FROM python:3.12-slim-bookworm

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1

# Engines + fonts (metric-compatible with MS core fonts, plus Noto for scripts).
RUN apt-get update && apt-get install -y --no-install-recommends \
      ghostscript qpdf tesseract-ocr tesseract-ocr-eng unpaper pngquant \
      libreoffice-writer-nogui libreoffice-calc-nogui libreoffice-impress-nogui \
      fonts-liberation fonts-crosextra-carlito fonts-crosextra-caladea fonts-noto-core \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --uid 10001 --create-home quire
WORKDIR /app
COPY apps/backend/pyproject.toml ./
COPY packages/tool-registry/tools.json /packages/tool-registry/tools.json
RUN pip install ".[worker,mcp]"
COPY apps/backend/app ./app
COPY apps/backend/migrations ./migrations

ENV QUIRE_REGISTRY_PATH=/packages/tool-registry/tools.json
USER quire
# Render (and most PaaS) inject $PORT; default 8000 for docker-compose.
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips=*"]

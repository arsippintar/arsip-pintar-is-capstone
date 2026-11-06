# =============================================================================
# Arsip Pintar — Backend Dockerfile
# -----------------------------------------------------------------------------
# Image ini menjalankan FastAPI + uvicorn di dalam container.
# - Stage 1 (deps): install requirements ke virtualenv di /opt/venv
# - Stage 2 (runtime): copy venv + kode aplikasi, run sebagai user non-root
#
# Port dikontrol via env PORT_BE (lihat app/core/config.py::Settings.PORT_BE).
# Default di-image = 7000. Untuk override saat run: docker run -e PORT_BE=8080 ...
# =============================================================================

FROM python:3.12-slim AS deps

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

# Build deps untuk paket dengan ekstensi C (asyncpg, cryptography). libpq-dev
# dibutuhkan psycopg2-binary versi source; gcc untuk fallback wheel yang missing.
#
# Catatan mirror: deb.debian.org pakai Fastly CDN, dari network tertentu
# sering timeout/404 intermiten saat apt-get update. Override via build-arg
#   docker build --build-arg APT_MIRROR=https://kartolo.sby.datautama.net.id/debian
# atau edit baris `sed` di bawah. Default = Surabaya mirror (cocok untuk
# deploy di Indonesia). Kalau deploy di region lain, ganti ke mirror terdekat.
ARG APT_MIRROR=https://kartolo.sby.datautama.net.id/debian
RUN set -eux; \
    for f in /etc/apt/sources.list.d/*.sources /etc/apt/sources.list; do \
        [ -f "$f" ] || continue; \
        sed -i -E "s#https?://deb\.debian\.org/debian#${APT_MIRROR}#g" "$f"; \
    done; \
    apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=60 -o Acquire::https::Timeout=60 update; \
    apt-get install -y --no-install-recommends \
        build-essential \
        gcc \
        libpq-dev; \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Hanya requirements dulu agar layer cache efektif.
COPY requirements.txt ./

RUN python -m venv /opt/venv \
    && /opt/venv/bin/pip install --upgrade pip \
    && /opt/venv/bin/pip install -r requirements.txt


# -----------------------------------------------------------------------------
# Runtime stage
# -----------------------------------------------------------------------------
FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    # Default port di-image. Override via -e PORT_BE=... saat run.
    # pydantic-settings juga membaca PORT_BE dari .env atau env shell,
    # jadi nilai yang lewat `docker run -e` / compose `environment` menang.
    PORT_BE=7000

# Hanya butuh libpq runtime + biner OCR. Tidak butuh gcc/build-essential
# di runtime image.
#
# OCR stack (lihat backend/app/core/ocr.py):
#   - poppler-utils    → pdfinfo, pdftoppm (dipakai pdf2image)
#   - tesseract-ocr    → engine OCR
#   - tesseract-ocr-{ind,eng} → language packs (lihat settings.OCR_LANG)
# Tanpa paket-paket ini, semua upload PDF/gambar gagal di-OCR dan akan
# di-silent-ignore sebagai non-akademik (lihat ArchiveResult.rejection_reason).
ARG APT_MIRROR=https://kartolo.sby.datautama.net.id/debian
RUN set -eux; \
    for f in /etc/apt/sources.list.d/*.sources /etc/apt/sources.list; do \
        [ -f "$f" ] || continue; \
        sed -i -E "s#https?://deb\.debian\.org/debian#${APT_MIRROR}#g" "$f"; \
    done; \
    apt-get -o Acquire::Retries=5 -o Acquire::http::Timeout=60 -o Acquire::https::Timeout=60 update; \
    apt-get install -y --no-install-recommends \
        libpq5 \
        curl \
        poppler-utils \
        tesseract-ocr \
        tesseract-ocr-ind \
        tesseract-ocr-eng; \
    rm -rf /var/lib/apt/lists/*

# User non-root untuk keamanan.
RUN groupadd --system --gid 1001 arsip && \
    useradd --system --uid 1001 --gid arsip --home /app arsip

WORKDIR /app

COPY --from=deps /opt/venv /opt/venv
COPY --chown=arsip:arsip . /app

USER arsip

EXPOSE 7000

# Healthcheck ke /health; kalau DB/MinIO unreachable → 503, cukup untuk
# docker compose healthcheck + kubernetes readinessProbe.
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD curl -fsS http://127.0.0.1:${PORT_BE}/health || exit 1

# uvicorn single-worker OK untuk beban latency-bound (web + upload RAM-first).
# Scale pakai --workers N jika traffic naik. --proxy-headers agar X-Forwarded-*
# diteruskan ke FastAPI (dipakai catat IP login & CORS).
CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT_BE:-7000} --proxy-headers"]

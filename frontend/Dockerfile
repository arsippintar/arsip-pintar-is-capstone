# =============================================================================
# Arsip Pintar — Frontend Dockerfile
# -----------------------------------------------------------------------------
# Multi-stage:
#   Stage 1 (build): node:22-alpine → install deps, build Vite → dist/
#   Stage 2 (serve): nginx:alpine  → serve dist/, reverse-proxy /api → backend
#
# Alasan pakai nginx (bukan vite preview):
#   - Image runtime kecil (~40MB), tidak ada Node di production
#   - Reverse-proxy /api ke backend dalam 1 hostname (menghindari CORS + port
#     terbuka kedua service ke publik)
#
# Port & upstream dikontrol via env:
#   PORT_FE       — listen port nginx di dalam container (default 80)
#   BACKEND_PORT  — port upstream service `backend` di docker network
#                   (default 7000). Harus sama dengan PORT_BE di backend.
# =============================================================================

# -----------------------------------------------------------------------------
# Stage 1: Build
# -----------------------------------------------------------------------------
FROM node:22-alpine AS build

WORKDIR /app

# Install deps dulu (cache-friendly). `npm ci` butuh package-lock.json.
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# Vite membake VITE_* ke dalam bundle, jadi harus di-set saat docker build.
# Override saat build: docker build --build-arg VITE_ARSIP_API_URL=...
# Default aman: /api (relatif) → FE bicara lewat reverse-proxy nginx.
ARG VITE_ARSIP_API_URL=/api
ARG VITE_ARSIP_API_PREFIX=/api
ARG VITE_ADMIN_EMAILS=
ARG VITE_EXTENSION_DOWNLOAD_URL=https://github.com/arsippintar/arsip-pintar-is-capstone/releases/latest/download/arsip-pintar-extension.zip
ENV VITE_ARSIP_API_URL=${VITE_ARSIP_API_URL} \
    VITE_ARSIP_API_PREFIX=${VITE_ARSIP_API_PREFIX} \
    VITE_ADMIN_EMAILS=${VITE_ADMIN_EMAILS}

COPY . .

RUN npm run build


# -----------------------------------------------------------------------------
# Stage 2: Serve via nginx
# -----------------------------------------------------------------------------
FROM nginx:1.27-alpine AS serve

# Mirror Alpine. Default = Fastly CDN (paling cepat saat reachable). Kalau
# dl-cdn.alpinelinux.org timeout dari environment build, override via:
#   docker build --build-arg APK_MIRROR=https://mirror.its.ac.id/alpine .
# `community` repo tidak dipakai di sini (cukup main), tapi tetap di-rewrite
# supaya konsisten kalau ada paket yg pindah ke community.
ARG APK_MIRROR=https://dl-cdn.alpinelinux.org/alpine
RUN set -eux; \
    sed -i -E "s#https?://dl-cdn\.alpinelinux\.org/alpine#${APK_MIRROR}#g" /etc/apk/repositories; \
    apk add --no-cache --repository=${APK_MIRROR}/v3.21/main bash gettext; \
    rm -rf /var/cache/apk/*

# Hapus default config & static site, ganti dengan milik kita.
RUN rm -rf /etc/nginx/conf.d/default.conf /usr/share/nginx/html/*

# Static assets hasil Vite build.
COPY --from=build /app/dist /usr/share/nginx/html

# Template konfigurasi nginx — akan di-render oleh docker-entrypoint.sh
# dengan envsubst pada container start.
COPY nginx.conf.template /etc/nginx/conf.d/default.conf.template
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Default values: override via `docker run -e` atau compose `environment`.
ENV PORT_FE=80 \
    BACKEND_PORT=7000

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
    CMD wget -qO- http://127.0.0.1:${PORT_FE}/healthz >/dev/null 2>&1 || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]


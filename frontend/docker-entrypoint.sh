#!/bin/sh
# =============================================================================
# docker-entrypoint.sh — frontend container
# -----------------------------------------------------------------------------
# Render nginx.conf.template → /etc/nginx/conf.d/default.conf dengan envsubst,
# lalu exec nginx di foreground.
#
# Env yang dipakai:
#   PORT_FE       — listen port nginx (default 80)
#   BACKEND_PORT  — port service `backend` di docker network (default 7000)
#
# envsubst hanya mensubstitusi variabel yang ada di argumen pertama, sehingga
# nginx variable ($host, $scheme, dll.) di file TIDAK ikut diganti — hanya
# placeholder ${PORT_FE} dan ${BACKEND_PORT}.
# =============================================================================
set -e

# Set default kalau env kosong / unset, supaya envsubst tidak menulis string
# kosong ke listen directive.
: "${PORT_FE:=80}"
: "${BACKEND_PORT:=7000}"
export PORT_FE BACKEND_PORT

envsubst '${PORT_FE} ${BACKEND_PORT}' \
    < /etc/nginx/conf.d/default.conf.template \
    > /etc/nginx/conf.d/default.conf

exec nginx -g 'daemon off;'

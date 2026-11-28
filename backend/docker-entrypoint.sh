#!/bin/sh
set -e

MODEL_DIR="${MODELS_FOLDER:-/app/models}"
MODEL_FILE="${CLASSIFIER_MODEL_FILE:-model.onnx}"
MARKER_FILE="$MODEL_DIR/.release_${MODEL_TAG:-default}"

mkdir -p "$MODEL_DIR"

# Unduh model dari GitHub Releases jika file model belum ada atau tag rilis berubah
if [ ! -f "$MODEL_DIR/$MODEL_FILE" ] || [ ! -f "$MARKER_FILE" ]; then
    if [ -n "$GITHUB_REPO" ] && [ -n "$MODEL_TAG" ] && [ -n "$MODEL_ASSET_NAME" ]; then
        echo "[ENTRYPOINT] Mengunduh model ($MODEL_ASSET_NAME) dari $GITHUB_REPO tag $MODEL_TAG..."
        
        RELEASE_API="https://api.github.com/repos/${GITHUB_REPO}/releases/tags/${MODEL_TAG}"
        if [ -n "$GITHUB_TOKEN" ]; then
            AUTH_HEADER="Authorization: Bearer ${GITHUB_TOKEN}"
        else
            AUTH_HEADER="X-Public: true"
        fi

        ASSET_URL=$(curl -sL -H "$AUTH_HEADER" -H "Accept: application/vnd.github+json" "$RELEASE_API" \
            | grep -B 3 "\"name\": \"${MODEL_ASSET_NAME}\"" \
            | grep '"url":' \
            | cut -d '"' -f 4)

        if [ -n "$ASSET_URL" ]; then
            rm -f "$MODEL_DIR"/.release_*
            curl -sL -H "$AUTH_HEADER" -H "Accept: application/octet-stream" "$ASSET_URL" \
                | tar -xz -C "$MODEL_DIR"
            touch "$MARKER_FILE"
            echo "[ENTRYPOINT] Model berhasil diekstrak ke $MODEL_DIR."
        else
            echo "[ENTRYPOINT] WARNING: Asset $MODEL_ASSET_NAME tidak ditemukan di release $MODEL_TAG. Aplikasi tetap jalan dengan fallback heuristik."
        fi
    else
        echo "[ENTRYPOINT] Variabel GITHUB_REPO / MODEL_TAG / MODEL_ASSET_NAME belum diset. Melewati auto-download."
    fi
else
    echo "[ENTRYPOINT] Model sudah tersedia di $MODEL_DIR ($MODEL_TAG)."
fi

exec "$@"
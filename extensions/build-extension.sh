#!/bin/bash

# Exit saat terjadi error
set -e

EXT_DIR="/data/project/arsip-pintar-is/extensions"
OUTPUT_ZIP="/data/project/arsip-pintar-is/arsip-pintar-extension.zip"

echo "=========================================="
echo "   Building Arsip Pintar Chrome Extension  "
echo "=========================================="

cd "$EXT_DIR"

# 1. Pastikan package 'zip' terinstall di Ubuntu
if ! command -v zip &> /dev/null; then
    echo "⚠️  Package 'zip' belum terinstall. Menginstall zip..."
    sudo apt-get update -qq && sudo apt-get install -y zip -qq
fi

# 2. Hapus berkas zip lama jika ada
if [ -f "$OUTPUT_ZIP" ]; then
    rm -f "$OUTPUT_ZIP"
    echo "🗑️  Menghapus build zip lama..."
fi

# 3. Zip seluruh folder ekstensi (mengabaikan file duplikat/root yang tidak perlu)
echo "📦 Membungkus berkas ke dalam ZIP..."
zip -r "$OUTPUT_ZIP" . \
    -x "build-extension.sh" \
    -x "*.git*" \
    -x "icon-16.png" \
    -x "icon-48.png" \
    -x "icon-128.png" \
    -x "README.md"

echo "=========================================="
echo "✅ Build Sukses!"
echo "📍 Lokasi File ZIP: $OUTPUT_ZIP"
echo "=========================================="

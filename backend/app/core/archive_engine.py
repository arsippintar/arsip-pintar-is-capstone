"""Engine "RAM-First & Compression" sesuai PRD Modul 3.

Alur untuk satu file upload::

    BytesIO ──▶ OCR (RAM) ──▶ IndoBERT (RAM) ──▶ Keputusan
                                                 │
                              ┌──────────────────┴──────────────────┐
                              ▼                                     ▼
                       Tidak valid                          Valid (akademik)
                       │                                     │
                       └─ Silent ignore              Kompresi (RAM) ─▶ MinIO + DB
                          (return None)              (kembalikan metadata + object_key)

File TIDAK PERNAH ditulis ke disk server. Kompresi bekerja langsung
pada buffer asli (BytesIO). Ini menjamin NFR #1 (10 MB cap) tidak
mendorong OOM karena worker tidak pernah menyentuh filesystem.
"""

from __future__ import annotations

import asyncio
import io
import logging
import uuid
from dataclasses import dataclass
from typing import Optional

from PIL import Image
import fitz

from app.core.classifier import classify_document
from app.core.config import settings
from app.core.minio import build_object_key, upload_object
from app.core.ocr import extract_text_from_bytes

logger = logging.getLogger(__name__)

IMAGE_MIME_PREFIXES = ("image/",)
PDF_MIME = "application/pdf"

# Watchdog: total pipeline OCR + classification + compression harus
# selesai dalam batas ini. Lebih dari itu akan di-cancel agar request
# gagal deterministically SEBELUM proxy hulu (Cloudflare/nginx) timeout.
# Default Cloudflare = 100s — kita pasang 25s supaya masih ada headroom
# untuk MinIO upload + DB insert + jaringan pulang-pergi.
PIPELINE_TIMEOUT_SECONDS = 25.0


@dataclass
class ArchiveResult:
    """Hasil akhir engine. ``stored=False`` artinya dokumen di-silent-ignore."""

    stored: bool
    object_key: Optional[str]
    label: str
    confidence: float
    compressed_bytes: Optional[bytes]
    compressed_size: int
    original_size: int
    ocr_text: str
    content_type: str
    file_name: str
    rejection_reason: Optional[str] = None


def _guess_mime(content_type: Optional[str], file_name: str) -> str:
    if content_type and content_type != "application/octet-stream":
        return content_type
    ext = file_name.lower().rsplit(".", 1)[-1] if "." in file_name else ""
    return {
        "pdf": PDF_MIME,
        "png": "image/png",
        "jpg": "image/jpeg",
        "jpeg": "image/jpeg",
        "webp": "image/webp",
        "tiff": "image/tiff",
        "tif": "image/tiff",
        "bmp": "image/bmp",
    }.get(ext, content_type or "application/octet-stream")


def _compress_image_in_ram(payload: bytes, original_size: int) -> bytes:
    """Kompresi semua format gambar (PNG/JPG/WEBP/BMP/TIFF) secara dinamis."""
    # < 500 KB: Lewatkan (Simpan Asli)
    if original_size < 500 * 1024:
        return payload

    img = Image.open(io.BytesIO(payload))

    # Pastikan mode warna kompatibel dengan format WEBP
    if img.mode in ("RGBA", "P", "LA", "CMYK"):
        img = img.convert("RGB")

    # Tentukan parameter berdasarkan ukuran awal
    if original_size <= 2 * 1024 * 1024:
        quality = 85
        max_dim = 2000
    else:  # > 2 MB hingga 10 MB
        quality = 75
        max_dim = 1500

    # Resize gambar jika dimensinya terlalu besar
    img.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)

    buf = io.BytesIO()
    img.save(buf, format="WEBP", quality=quality, method=4)
    compressed_bytes = buf.getvalue()

    # Jika hasil kompresi justru lebih besar dari file asli, kembalikan file asli
    if len(compressed_bytes) >= original_size:
        return payload

    return compressed_bytes

def _compress_pdf_in_ram(payload: bytes, original_size: int) -> bytes:
    """Kompresi PDF di RAM dengan merekonstruksi/downsample gambar di dalam halaman PDF."""
    if original_size < 500 * 1024:
        return payload  # < 500 KB: Lewatkan (Simpan Asli)

    target_dpi = 200 if original_size <= 2 * 1024 * 1024 else 150

    try:
        doc = fitz.open(stream=payload, filetype="pdf")
        new_doc = fitz.open()  # Buat dokumen PDF baru yang terkompresi

        for page in doc:
            # Render halaman ke piksel dengan DPI target
            pix = page.get_pixmap(dpi=target_dpi)
            
            # Konversi pixmap ke JPEG terkompresi di RAM
            img_data = pix.tobytes(output="jpeg", jpg_quality=75)
            
            # Buat halaman baru di PDF target dengan ukuran sesuai halaman asli
            rect = page.rect
            new_page = new_doc.new_page(width=rect.width, height=rect.height)
            
            # Sisipkan gambar yang sudah dikompresi ke halaman baru
            new_page.insert_image(rect, stream=img_data)

        buf = io.BytesIO()
        new_doc.save(buf, garbage=4, deflate=True)
        compressed_bytes = buf.getvalue()

        # Keamanan: Jika hasil kompresi justru lebih besar dari file asli, gunakan file asli
        if len(compressed_bytes) >= original_size:
            return payload

        return compressed_bytes
    except Exception:
        logger.exception("Kompresi PDF gagal, simpan dokumen asli")
        return payload

def _compress_pdf_skip(payload: bytes) -> bytes:
    """MVP: kompresi PDF belum diimplementasi (butuh pikepdf / qpdf).
    Kembalikan apa adanya; kompresi akan dipasang di iterasi berikutnya.
    File PDF hasil scan umumnya sudah dikompresi oleh sumber."""
    return payload


def _compress_in_ram(payload: bytes, mime: str) -> bytes:
    """Entry point kompresi berbasis RAM."""
    original_size = len(payload)
    if mime == PDF_MIME:
        return _compress_pdf_in_ram(payload, original_size)
    if mime.startswith(IMAGE_MIME_PREFIXES) and mime != "image/svg+xml":
        try:
            return _compress_image_in_ram(payload, original_size)
        except Exception:
            logger.exception("Kompresi gambar gagal, simpan asli")
            return payload
    return payload


async def process_upload(
    payload: bytes,
    file_name: str,
    content_type: Optional[str],
    user_id: uuid.UUID,
) -> ArchiveResult:
    """Engine utama: terima Bytes, kembalikan keputusan + hasil siap-upload.

    Parameter ``payload`` adalah byte stream yang sudah di-buffer di RAM
    oleh ``UploadFile.read()``. Fungsi ini TIDAK menyentuh disk.

    Pipeline dibungkus ``asyncio.wait_for(PIPELINE_TIMEOUT_SECONDS)`` —
    kalau OCR + classification + compression tidak selesai dalam 25s,
    request di-cancel dan kembalikan ``rejection_reason="ocr_timeout"``.
    Tujuannya: gagal deterministically SEBELUM Cloudflare/nginx upstream
    timeout (default 100s), supaya user tidak dapat 524 saat dokumen
    sebenarnya masih diproses.
    """
    if not payload:
        return ArchiveResult(
            stored=False, object_key=None,
            label=None, confidence=0.0,
            compressed_bytes=None, compressed_size=0, original_size=0,
            ocr_text="", content_type="", file_name=file_name,
            rejection_reason="empty",
        )
    if len(payload) > settings.MAX_FILE_SIZE_BYTES:
        return ArchiveResult(
            stored=False, object_key=None,
            label=None, confidence=0.0,
            compressed_bytes=None, compressed_size=len(payload), original_size=len(payload),
            ocr_text="", content_type=content_type or "", file_name=file_name,
            rejection_reason="oversize",
        )

    mime = _guess_mime(content_type, file_name)
    original_size = len(payload)

    # Wrap OCR + classification + compression dalam satu watchdog.
    # MinIO upload & DB insert dilakukan SETELAH watchdog selesai —
    # sehingga tahap-tahap yang lambat hanya yang terkait engine AI,
    # bukan I/O yang bisa dikontrol lain.
    try:
        return await asyncio.wait_for(
            _run_pipeline(payload, mime, original_size, file_name),
            timeout=PIPELINE_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        logger.warning(
            "Engine pipeline timeout (>%ss) — cancel: file=%s size=%d mime=%s",
            PIPELINE_TIMEOUT_SECONDS, file_name, original_size, mime,
        )
        return ArchiveResult(
            stored=False, object_key=None,
            label=None, confidence=0.0,
            compressed_bytes=None, compressed_size=0, original_size=original_size,
            ocr_text="", content_type=mime, file_name=file_name,
            rejection_reason="ocr_timeout",
        )


async def _run_pipeline(
    payload: bytes, mime: str, original_size: int, file_name: str
) -> ArchiveResult:
    """Inner pipeline — dieksekusi di bawah watchdog.

    Dipisah supaya ``asyncio.wait_for`` bisa cancel coroutine ini
    (tidak bisa cancel sync ``_compress_in_ram`` — tapi itu cepat,
    <100ms untuk gambar, jadi tidak masalah).
    """
    # 1) OCR di RAM
    ocr_text = await extract_text_from_bytes(payload, mime)
    if len(ocr_text.strip()) < settings.OCR_MIN_TEXT_LENGTH:
        return ArchiveResult(
            stored=False, object_key=None,
            label=None, confidence=0.0,
            compressed_bytes=None, compressed_size=0, original_size=original_size,
            ocr_text=ocr_text, content_type=mime, file_name=file_name,
            rejection_reason="no_text",
        )

    # 2) IndoBERT di RAM
    classification = await classify_document(ocr_text)
    if not classification.is_valid:
        return ArchiveResult(
            stored=False, object_key=None,
            label=classification.label, confidence=classification.confidence,
            compressed_bytes=None, compressed_size=0, original_size=original_size,
            ocr_text=ocr_text, content_type=mime, file_name=file_name,
            rejection_reason="not_academic",
        )

    # 3) Kompresi di RAM
    compressed = _compress_in_ram(payload, mime)
    compressed_size = len(compressed)
    if compressed_size == 0:
        return ArchiveResult(
            stored=False, object_key=None,
            label=classification.label, confidence=classification.confidence,
            compressed_bytes=None, compressed_size=0, original_size=original_size,
            ocr_text=ocr_text, content_type=mime, file_name=file_name,
            rejection_reason="compression_failed",
        )

    return ArchiveResult(
        stored=True,
        object_key=None,  # baru diisi setelah sukses upload MinIO
        label=classification.label,
        confidence=classification.confidence,
        compressed_bytes=compressed,
        compressed_size=compressed_size,
        original_size=original_size,
        ocr_text=ocr_text,
        content_type=mime,
        file_name=file_name,
    )


async def upload_to_minio(result: ArchiveResult, user_id: uuid.UUID) -> str:
    """Setelah ``process_upload`` memutuskan ``stored=True``, panggil ini
    untuk benar-benar menaruh file di MinIO dan mengisi ``object_key``."""
    object_key = build_object_key(user_id, result.file_name)
    await upload_object(
        object_key,
        io.BytesIO(result.compressed_bytes),
        length=result.compressed_size,
        content_type=result.content_type,
    )
    result.object_key = object_key
    return object_key

"""OCR — ekstrak teks dari PDF / gambar di RAM.

PRD: file TIDAK BOLEH ditulis ke disk. PDF di-decode per-halaman dari
``BytesIO`` menggunakan ``pdf2image`` (butuh Poppler di sistem), dan
gambar diproses langsung dari byte stream dengan Pillow.

Tesseract diakses via ``pytesseract``. Bahasa default ``ind+eng`` (Indonesia
+ Inggris) supaya bisa handle KRS/KHS/Sertifikat dwibahasa.
"""

from __future__ import annotations

import io
import re
import logging
from typing import List, Optional

from PIL import Image

from app.core.config import settings

logger = logging.getLogger(__name__)

IMAGE_MIME_PREFIXES = ("image/",)
PDF_MIME = "application/pdf"


def _looks_like_image(mime: Optional[str]) -> bool:
    return bool(mime) and mime.startswith(IMAGE_MIME_PREFIXES) and mime != "image/svg+xml"


def _looks_like_pdf(mime: Optional[str]) -> bool:
    return mime == PDF_MIME

def clean_ocr_text(text: str) -> str:
    """Merapikan teks hasil OCR per kata dan menghapus spasi/newline berlebih."""
    if not text:
        return ""
    text = re.sub(r'[\r\n\t]+', ' ', text)
    text = re.sub(r'\s+', ' ', text)
    return text.strip()

async def extract_text_from_bytes(payload: bytes, mime: Optional[str]) -> str:
    """Entry point: BytesIO → string teks hasil OCR.

    ``payload`` adalah byte stream file hasil upload. Fungsi ini TIDAK
    pernah menulis ``payload`` ke disk; PDF sementara dirender ke gambar
    via Poppler (memang butuh tempfile untuk proses render, tapi file
    sumber tetap hanya di RAM).
    """
    if not payload:
        return ""

    if _looks_like_pdf(mime):
        return await _ocr_pdf(payload)
    if _looks_like_image(mime):
        return await _ocr_image_bytes(payload)
    # Tipe lain (docx, xlsx, dll) — di MVP tidak di-support OCR.
    # Return string kosong; upstream akan anggap "bukan dokumen akademik".
    return ""


async def _ocr_image_bytes(payload: bytes) -> str:
    import asyncio

    def _do() -> str:
        import pytesseract

        img = Image.open(io.BytesIO(payload))
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")
        raw_text = pytesseract.image_to_string(img, lang=settings.OCR_LANG)
        return clean_ocr_text(raw_text)

    try:
        return await asyncio.to_thread(_do)
    except Exception:
        logger.exception("OCR gambar gagal")
        return ""


async def _ocr_pdf(payload: bytes) -> str:
    """Render PDF ke gambar per halaman lalu OCR.

    ``pdf2image.convert_from_bytes`` membaca PDF langsung dari memory;
    file sumber tidak pernah ditulis ke disk server."""
    import asyncio

    def _do() -> str:
        import pytesseract
        from pdf2image import convert_from_bytes

        images = convert_from_bytes(payload, dpi=200)
        texts: List[str] = []
        for img in images:
            if img.mode != "RGB":
                img = img.convert("RGB")
            texts.append(pytesseract.image_to_string(img, lang=settings.OCR_LANG))
         
        full_text = "\n".join(texts)
        return clean_ocr_text(full_text)

    try:
        return await asyncio.to_thread(_do)
    except Exception:
        logger.exception("OCR PDF gagal")
        return ""


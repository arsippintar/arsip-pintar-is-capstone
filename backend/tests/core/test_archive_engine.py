import asyncio
import io
import os
import uuid
from unittest.mock import AsyncMock, MagicMock

import fitz
import pytest
from PIL import Image

from app.core import archive_engine
from app.core.archive_engine import (
    FAILED_REASONS,
    IGNORED_REASONS,
    REJECTION_MESSAGES,
    ArchiveResult,
    _compress_image_in_ram,
    _compress_in_ram,
    _compress_pdf_in_ram,
    _compress_pdf_skip,
    _guess_mime,
    get_rejection_message,
    is_supported_file,
    process_upload,
    upload_to_minio,
)
from app.core.classifier import ClassificationResult
from app.core.config import settings


def _buat_gambar_dummy(width=2500, height=2500, mode="RGBA", fmt="PNG") -> bytes:
    """Helper membuat file gambar asli di RAM dengan ukuran tertentu."""
    raw = os.urandom(width * height * (4 if mode == "RGBA" else 3))
    img = Image.frombytes(mode, (width, height), raw)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


def _buat_pdf_dummy() -> bytes:
    """Helper membuat file PDF di RAM dengan ukuran di atas batas 500 KB."""
    doc = fitz.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((50, 50), "Dokumen Kartu Rencana Studi Mahasiswa")
    img_bytes = _buat_gambar_dummy(width=600, height=600, mode="RGB", fmt="PNG")
    page.insert_image(fitz.Rect(50, 100, 400, 400), stream=img_bytes)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


# ==========================================
# 1. Pengujian Fungsi Baru: Rejection Message & Validasi File
# ==========================================
def test_get_rejection_message_semua_cabang():
    # Cabang 1: reason None atau string kosong -> pesan fallback default
    assert get_rejection_message(None) == "Dokumen gagal diproses oleh sistem."
    assert get_rejection_message("") == "Dokumen gagal diproses oleh sistem."

    # Cabang 2: reason terdaftar di REJECTION_MESSAGES
    for code in IGNORED_REASONS | FAILED_REASONS:
        msg = get_rejection_message(code)
        assert msg == REJECTION_MESSAGES[code]
        assert len(msg) > 10

    # Cabang 3: reason tidak dikenal -> format fallback dengan nama kode
    assert get_rejection_message("custom_error") == "Dokumen ditolak oleh sistem (custom_error)."


@pytest.mark.parametrize(
    "content_type, file_name, expected",
    [
        # Cabang MIME eksplisit valid (termasuk parameter tambahan setelah titik koma)
        ("application/pdf", "dokumen.unknown", True),
        ("image/jpeg; charset=utf-8", "foto", True),
        ("IMAGE/WEBP", "scan.bin", True),
        # Cabang MIME eksplisit tidak diizinkan (meski ekstensi file .pdf)
        ("image/svg+xml", "vektor.svg", False),
        ("application/vnd.openxmlformats-officedocument.wordprocessingml.document", "surat.docx", False),
        ("text/plain", "palsu.pdf", False),
        # Cabang MIME kosong atau generic octet-stream -> fallback ke ekstensi
        (None, "krs_semester_5.PDF", True),
        ("", "sertifikat.tiff", True),
        ("application/octet-stream", "transkrip.png", True),
        ("binary/octet-stream", "ijazah.jpeg", True),
        ("application/octet-stream", "malware.exe", False),
        (None, "file_tanpa_ekstensi", False),
    ],
)
def test_is_supported_file(content_type, file_name, expected):
    assert is_supported_file(content_type, file_name) is expected


# ==========================================
# 2. Pengujian _guess_mime
# ==========================================
@pytest.mark.parametrize(
    "content_type, file_name, expected",
    [
        ("image/png", "dokumen.unknown", "image/png"),
        ("application/octet-stream", "krs.pdf", "application/pdf"),
        (None, "foto.JPEG", "image/jpeg"),
        ("", "scan.webp", "image/webp"),
        ("application/octet-stream", "file_tanpa_ekstensi", "application/octet-stream"),
        (None, "arsip.xyz", "application/octet-stream"),
    ],
)
def test_guess_mime(content_type, file_name, expected):
    assert _guess_mime(content_type, file_name) == expected


# ==========================================
# 3. Pengujian Kompresi Gambar & PDF di RAM
# ==========================================
def test_compress_image_dibawah_500kb_dilewati():
    payload_kecil = b"x" * (100 * 1024)
    assert _compress_image_in_ram(payload_kecil, len(payload_kecil)) == payload_kecil


def test_compress_image_rgba_sedang_dan_besar():
    # Cabang <= 2 MB (max_dim=2000, quality=85) + konversi RGBA -> RGB
    img_sedang = _buat_gambar_dummy(width=500, height=500, mode="RGBA", fmt="PNG")
    hasil_sedang = _compress_image_in_ram(img_sedang, 1024 * 1024)
    assert len(hasil_sedang) < 1024 * 1024
    assert Image.open(io.BytesIO(hasil_sedang)).format == "WEBP"

    # Cabang > 2 MB (max_dim=1500, quality=75)
    img_besar = _buat_gambar_dummy(width=2200, height=2200, mode="RGB", fmt="PNG")
    hasil_besar = _compress_image_in_ram(img_besar, len(img_besar))
    assert len(hasil_besar) < len(img_besar)
    assert max(Image.open(io.BytesIO(hasil_besar)).size) <= 1500


def test_compress_pdf_dan_routing():
    # PDF < 500 KB dilewati
    kecil = b"%PDF-1.4 dummy"
    assert _compress_pdf_in_ram(kecil, len(kecil)) == kecil
    assert _compress_pdf_skip(kecil) == kecil

    # PDF >= 500 KB dikompresi
    pdf_besar = _buat_pdf_dummy()
    hasil_pdf = _compress_pdf_in_ram(pdf_besar, len(pdf_besar))
    assert hasil_pdf.startswith(b"%PDF")

    # PDF korup -> fallback kembalikan payload asli
    pdf_korup = b"bukan_file_pdf_valid" * 30000
    assert _compress_pdf_in_ram(pdf_korup, len(pdf_korup)) == pdf_korup

    # Routing SVG & gambar korup
    svg_data = b"<svg></svg>" * 60000
    assert _compress_in_ram(svg_data, "image/svg+xml") == svg_data

    img_korup = b"gambar_rusak" * 50000
    assert _compress_in_ram(img_korup, "image/png") == img_korup


# ==========================================
# 4. Pengujian Async process_upload & Pipeline
# ==========================================
@pytest.mark.asyncio
async def test_process_upload_empty_dan_oversize(monkeypatch):
    uid = uuid.uuid4()

    res_empty = await process_upload(b"", "kosong.pdf", "application/pdf", uid)
    assert res_empty.stored is False
    assert res_empty.rejection_reason == "empty"

    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 100)
    res_over = await process_upload(b"x" * 101, "besar.pdf", "application/pdf", uid)
    assert res_over.stored is False
    assert res_over.rejection_reason == "oversize"


@pytest.mark.asyncio
async def test_process_upload_timeout(monkeypatch):
    uid = uuid.uuid4()
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 10 * 1024 * 1024)
    monkeypatch.setattr(archive_engine, "PIPELINE_TIMEOUT_SECONDS", 0.01)

    async def _slow_ocr(*args, **kwargs):
        await asyncio.sleep(0.1)
        return "teks"

    monkeypatch.setattr(archive_engine, "extract_text_from_bytes", _slow_ocr)

    res = await process_upload(b"data_pdf", "lambat.pdf", "application/pdf", uid)
    assert res.stored is False
    assert res.rejection_reason == "ocr_timeout"


@pytest.mark.asyncio
async def test_process_upload_no_text_dan_not_academic(monkeypatch):
    uid = uuid.uuid4()
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 10 * 1024 * 1024)
    monkeypatch.setattr(settings, "OCR_MIN_TEXT_LENGTH", 10)

    # Cabang no_text
    monkeypatch.setattr(archive_engine, "extract_text_from_bytes", AsyncMock(return_value="  abc  "))
    res_notext = await process_upload(b"data", "buram.png", "image/png", uid)
    assert res_notext.stored is False
    assert res_notext.rejection_reason == "no_text"

    # Cabang not_academic
    monkeypatch.setattr(
        archive_engine, "extract_text_from_bytes", AsyncMock(return_value="Struk belanja minimarket")
    )
    monkeypatch.setattr(
        archive_engine,
        "classify_document",
        AsyncMock(return_value=ClassificationResult(label=None, confidence=0.1, is_valid=False)),
    )
    res_non_akad = await process_upload(b"data", "struk.jpg", "image/jpeg", uid)
    assert res_non_akad.stored is False
    assert res_non_akad.rejection_reason == "not_academic"


@pytest.mark.asyncio
async def test_process_upload_compression_failed_dan_sukses(monkeypatch):
    uid = uuid.uuid4()
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 10 * 1024 * 1024)
    monkeypatch.setattr(settings, "OCR_MIN_TEXT_LENGTH", 5)
    monkeypatch.setattr(
        archive_engine,
        "extract_text_from_bytes",
        AsyncMock(return_value="Kartu Rencana Studi Mahasiswa"),
    )
    monkeypatch.setattr(
        archive_engine,
        "classify_document",
        AsyncMock(return_value=ClassificationResult(label="KRS", confidence=0.98, is_valid=True)),
    )

    # Cabang compression_failed
    monkeypatch.setattr(archive_engine, "_compress_in_ram", lambda p, m: b"")
    res_fail = await process_upload(b"data_khs", "khs.pdf", "application/pdf", uid)
    assert res_fail.stored is False
    assert res_fail.rejection_reason == "compression_failed"

    # Cabang sukses penuh
    monkeypatch.undo()
    monkeypatch.setattr(settings, "MAX_FILE_SIZE_BYTES", 10 * 1024 * 1024)
    monkeypatch.setattr(settings, "OCR_MIN_TEXT_LENGTH", 5)
    monkeypatch.setattr(
        archive_engine,
        "extract_text_from_bytes",
        AsyncMock(return_value="Kartu Rencana Studi Mahasiswa"),
    )
    monkeypatch.setattr(
        archive_engine,
        "classify_document",
        AsyncMock(return_value=ClassificationResult(label="KRS", confidence=0.98, is_valid=True)),
    )
    res_ok = await process_upload(b"konten_krs_valid", "krs.pdf", "application/pdf", uid)
    assert res_ok.stored is True
    assert res_ok.label == "KRS"
    assert res_ok.rejection_reason is None


# ==========================================
# 5. Pengujian upload_to_minio
# ==========================================
@pytest.mark.asyncio
async def test_upload_to_minio(monkeypatch):
    uid = uuid.uuid4()
    mock_build_key = MagicMock(return_value=f"{uid}/2026/krs.pdf")
    mock_upload = AsyncMock()
    monkeypatch.setattr(archive_engine, "build_object_key", mock_build_key)
    monkeypatch.setattr(archive_engine, "upload_object", mock_upload)
    result = ArchiveResult(
    stored=True,
    object_key=None,
    label="KRS",
    confidence=0.95,
    compressed_bytes=b"isi_pdf",
    compressed_size=7,
    original_size=10,
    ocr_text="Kartu Rencana Studi",
    content_type="application/pdf",
    file_name="krs.pdf",
    )
    key = await upload_to_minio(result, uid)
    assert key == f"{uid}/2026/krs.pdf"
    assert result.object_key == f"{uid}/2026/krs.pdf"
    mock_upload.assert_awaited_once()

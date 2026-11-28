import io
from unittest.mock import MagicMock
import pytest
from PIL import Image

from app.core.config import settings
from app.core.ocr import (
    _looks_like_image,
    _looks_like_pdf,
    _ocr_image_bytes,
    _ocr_pdf,
    clean_ocr_text,
    extract_text_from_bytes,
)


def _buat_bytes_gambar(mode="RGB", fmt="PNG") -> bytes:
    """Helper membuat gambar valid di RAM."""
    color = (255, 0, 0, 255) if mode == "RGBA" else (255, 0, 0) if mode == "RGB" else 128
    img = Image.new(mode, (50, 50), color=color)
    buf = io.BytesIO()
    img.save(buf, format=fmt)
    return buf.getvalue()


# ==========================================
# 1. Pengujian Deteksi MIME & Pembersih Teks
# ==========================================
@pytest.mark.parametrize(
    "mime, expected",
    [
        ("image/png", True),
        ("image/jpeg", True),
        ("image/webp", True),
        ("image/svg+xml", False),  # Cabang pengecualian SVG
        ("application/pdf", False),
        (None, False),
        ("", False),
    ],
)
def test_looks_like_image(mime, expected):
    assert _looks_like_image(mime) is expected


def test_looks_like_pdf():
    assert _looks_like_pdf("application/pdf") is True
    assert _looks_like_pdf("image/png") is False
    assert _looks_like_pdf(None) is False


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("", ""),  # Cabang input kosong
        (None, ""),  # Cabang input None
        ("   Kartu\n\nRencana\t\tStudi   \r\n  Mahasiswa  ", "Kartu Rencana Studi Mahasiswa"),
    ],
)
def test_clean_ocr_text(raw, expected):
    assert clean_ocr_text(raw) == expected


# ==========================================
# 2. Pengujian Entry Point extract_text_from_bytes
# ==========================================
@pytest.mark.asyncio
async def test_extract_text_from_bytes_routing(mocker):
    # Cabang 1: Payload kosong
    assert await extract_text_from_bytes(b"", "application/pdf") == ""

    # Cabang 2: MIME PDF -> panggil _ocr_pdf
    mock_ocr_pdf = mocker.patch("app.core.ocr._ocr_pdf", return_value="Teks dari PDF")
    assert await extract_text_from_bytes(b"%PDF-dummy", "application/pdf") == "Teks dari PDF"
    mock_ocr_pdf.assert_awaited_once()

    # Cabang 3: MIME Gambar -> panggil _ocr_image_bytes
    mock_ocr_img = mocker.patch("app.core.ocr._ocr_image_bytes", return_value="Teks dari Gambar")
    assert await extract_text_from_bytes(b"img-dummy", "image/jpeg") == "Teks dari Gambar"
    mock_ocr_img.assert_awaited_once()

    # Cabang 4: Tipe file tidak didukung (mis. DOCX / SVG / None)
    assert await extract_text_from_bytes(b"docx-dummy", "application/msword") == ""
    assert await extract_text_from_bytes(b"<svg/>", "image/svg+xml") == ""


# ==========================================
# 3. Pengujian _ocr_image_bytes
# ==========================================
@pytest.mark.asyncio
async def test_ocr_image_bytes_skenario(mocker, monkeypatch):
    monkeypatch.setattr(settings, "OCR_LANG", "ind+eng")

    mock_pytesseract = MagicMock()
    mock_pytesseract.image_to_string.return_value = "  Kartu   Hasil\nStudi  "
    mocker.patch.dict("sys.modules", {"pytesseract": mock_pytesseract})

    # Cabang 1: Mode RGBA (bukan RGB/L -> masuk blok konversi RGB)
    rgba_bytes = _buat_bytes_gambar(mode="RGBA", fmt="PNG")
    hasil_rgba = await _ocr_image_bytes(rgba_bytes)
    assert hasil_rgba == "Kartu Hasil Studi"

    # Cabang 2: Mode L / Grayscale (sudah didukung -> tidak perlu convert)
    gray_bytes = _buat_bytes_gambar(mode="L", fmt="PNG")
    hasil_gray = await _ocr_image_bytes(gray_bytes)
    assert hasil_gray == "Kartu Hasil Studi"

    # Cabang 3: Gambar rusak / korup -> masuk except Exception dan return ""
    hasil_korup = await _ocr_image_bytes(b"bukan_gambar_valid")
    assert hasil_korup == ""


# ==========================================
# 4. Pengujian _ocr_pdf
# ==========================================
@pytest.mark.asyncio
async def test_ocr_pdf_skenario(mocker, monkeypatch):
    monkeypatch.setattr(settings, "OCR_LANG", "ind")

    # Buat 2 halaman dummy: halaman 1 RGB, halaman 2 RGBA (menguji cabang img.mode != "RGB")
    page1 = Image.new("RGB", (50, 50))
    page2 = Image.new("RGBA", (50, 50))

    mock_pdf2image = MagicMock()
    mock_pdf2image.convert_from_bytes.return_value = [page1, page2]

    mock_pytesseract = MagicMock()
    mock_pytesseract.image_to_string.side_effect = ["Halaman 1\nTranskrip", "Halaman 2\tIPK 3.95"]

    mocker.patch.dict(
        "sys.modules",
        {
            "pdf2image": mock_pdf2image,
            "pytesseract": mock_pytesseract,
        },
    )

    # Cabang 1: Sukses multi-halaman
    hasil = await _ocr_pdf(b"%PDF-1.4 valid bytes")
    assert hasil == "Halaman 1 Transkrip Halaman 2 IPK 3.95"
    assert mock_pytesseract.image_to_string.call_count == 2

    # Cabang 2: Error saat konversi PDF -> masuk except Exception dan return ""
    mock_pdf2image.convert_from_bytes.side_effect = RuntimeError("PDF korup")
    hasil_gagal = await _ocr_pdf(b"pdf_rusak")
    assert hasil_gagal == ""

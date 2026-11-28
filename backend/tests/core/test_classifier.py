from pathlib import Path
from unittest.mock import MagicMock
import numpy as np
import pytest

from app.core import classifier
from app.core.config import settings


@pytest.fixture(autouse=True)
def bersihkan_state_classifier(monkeypatch):
    """Pastikan state global (_session, _tokenizer, _last_warn_ts) bersih sebelum/sesudah tiap tes."""
    classifier.reset_session()
    monkeypatch.setattr(classifier, "_tokenizer", None)
    monkeypatch.setattr(classifier, "_last_warn_ts", 0.0)
    yield
    classifier.reset_session()


# ==========================================
# 1. Pengujian _resolve_model_path
# ==========================================
def test_resolve_model_path_relatif_dan_absolut(monkeypatch):
    # Cabang 1: Path relatif
    monkeypatch.setattr(settings, "MODELS_FOLDER", "models_rel")
    monkeypatch.setattr(settings, "CLASSIFIER_MODEL_FILE", "model.onnx")
    path_rel = classifier._resolve_model_path()
    assert path_rel.is_absolute()
    assert path_rel.name == "model.onnx"
    assert "models_rel" in str(path_rel)

    # Cabang 2: Path absolut
    monkeypatch.setattr(settings, "MODELS_FOLDER", "/tmp/custom_models")
    path_abs = classifier._resolve_model_path()
    assert path_abs == Path("/tmp/custom_models/model.onnx")


# ==========================================
# 2. Pengujian _load_session, warmup, & reset_session
# ==========================================
def test_load_session_sukses_dan_cache(mocker, tmp_path, monkeypatch):
    dummy_model = tmp_path / "model.onnx"
    dummy_model.write_bytes(b"dummy")

    monkeypatch.setattr(settings, "MODELS_FOLDER", str(tmp_path))
    monkeypatch.setattr(settings, "CLASSIFIER_MODEL_FILE", "model.onnx")

    mock_ort = MagicMock()
    mock_session_instance = MagicMock()
    mock_ort.InferenceSession.return_value = mock_session_instance
    mocker.patch.dict("sys.modules", {"onnxruntime": mock_ort})

    # Panggilan pertama: load dari disk (via warmup)
    classifier.warmup()
    assert classifier._session is mock_session_instance
    assert mock_ort.InferenceSession.call_count == 1

    # Panggilan kedua: ambil dari cache (_session is not None)
    sess = classifier._load_session()
    assert sess is mock_session_instance
    assert mock_ort.InferenceSession.call_count == 1


def test_load_session_gagal_dan_cooldown_warning(mocker, caplog, monkeypatch):
    monkeypatch.setattr(settings, "MODELS_FOLDER", "/path/tidak/ada/sama/sekali")
    mock_time = mocker.patch("time.time")

    # Percobaan 1 pada detik ke-100 -> harus log warning
    mock_time.return_value = 100.0
    assert classifier._load_session() is None
    assert "Model klasifikasi ONNX gagal di-load" in caplog.text

    caplog.clear()

    # Percobaan 2 pada detik ke-120 (< 60s cooldown) -> tidak boleh spam log
    mock_time.return_value = 120.0
    assert classifier._load_session() is None
    assert caplog.text == ""

    # Percobaan 3 pada detik ke-170 (> 60s cooldown) -> log warning lagi
    mock_time.return_value = 170.0
    assert classifier._load_session() is None
    assert "Model klasifikasi ONNX gagal di-load" in caplog.text


# ==========================================
# 3. Pengujian _features
# ==========================================
def test_features_kosong_dan_normal():
    vec_kosong = classifier._features("")
    assert vec_kosong.shape == (1, 32)
    assert np.sum(vec_kosong) == 0.0

    vec_normal = classifier._features("Kartu Rencana Studi Mahasiswa")
    assert vec_normal.shape == (1, 32)
    assert np.isclose(np.sum(vec_normal), 1.0)


# ==========================================
# 4. Pengujian Fungsi Baru: _verify_and_refine_with_keywords
# ==========================================
def test_verify_and_refine_with_keywords_semua_cabang(monkeypatch):
    monkeypatch.setattr(settings, "CLASSIFIER_CONFIDENCE_THRESHOLD", 0.75)

    # Cabang 1: Tidak ada keyword akademik di teks OCR -> ditolak sebagai "Lainnya" (is_valid=False)
    res_lainnya = classifier._verify_and_refine_with_keywords(
        text="Nota pembelian pulsa dan paket data internet",
        model_label="KRS",
        model_confidence=0.92345,
    )
    assert res_lainnya.label == "Lainnya"
    assert res_lainnya.confidence == 0.9234
    assert res_lainnya.is_valid is False

    # Cabang 2: Prediksi model cocok dengan keyword di teks OCR -> label & confidence dipertahankan
    res_cocok = classifier._verify_and_refine_with_keywords(
        text="Kartu Hasil Studi Semester Genap IPS 3.85",
        model_label="KHS",
        model_confidence=0.8812,
    )
    assert res_cocok.label == "KHS"
    assert res_cocok.confidence == 0.8812
    assert res_cocok.is_valid is True

    # Cabang 3a: Model salah tebak kelas (misal "KRS"), padahal teks berisi "Transkrip Nilai"
    # dan confidence model (0.40) di bawah threshold (0.75) -> dikoreksi ke "Transkrip" dengan conf=0.75
    res_koreksi_low = classifier._verify_and_refine_with_keywords(
        text="Transkrip Nilai Akademik IPK 3.90",
        model_label="KRS",
        model_confidence=0.40,
    )
    assert res_koreksi_low.label == "Transkrip"
    assert res_koreksi_low.confidence == 0.75
    assert res_koreksi_low.is_valid is True

    # Cabang 3b: Model salah tebak kelas dengan confidence tinggi (0.91 > threshold) -> pertahankan 0.91
    res_koreksi_high = classifier._verify_and_refine_with_keywords(
        text="Sertifikat Workshop Nasional",
        model_label="KHS",
        model_confidence=0.91,
    )
    assert res_koreksi_high.label == "Sertifikat"
    assert res_koreksi_high.confidence == 0.91
    assert res_koreksi_high.is_valid is True


# ==========================================
# 5. Pengujian _heuristic_classify
# ==========================================
@pytest.mark.parametrize(
    "teks, expected_label, expected_conf, expected_valid",
    [
        ("", None, 0.0, False),
        ("   \n\t  ", None, 0.0, False),
        (None, None, 0.0, False),
        ("Dokumen Kartu Rencana Studi Semester Ganjil", "KRS", 0.85, True),
        ("Berikut adalah Kartu Hasil Studi anda", "KHS", 0.85, True),
        ("Transkrip Nilai Akademik dan IPK 3.90", "Transkrip", 0.85, True),
        ("Sertifikat Pelatihan Nasional", "Sertifikat", 0.80, True),
        ("Resep masakan nasi goreng spesial", None, 0.0, False),
    ],
)
def test_heuristic_classify_skenario(monkeypatch, teks, expected_label, expected_conf, expected_valid):
    monkeypatch.setattr(settings, "CLASSIFIER_CONFIDENCE_THRESHOLD", 0.70)
    hasil = classifier._heuristic_classify(teks)

    assert hasil.label == expected_label
    assert hasil.confidence == expected_conf
    assert hasil.is_valid is expected_valid


def test_heuristic_classify_dibawah_threshold(monkeypatch):
    monkeypatch.setattr(settings, "CLASSIFIER_CONFIDENCE_THRESHOLD", 0.95)
    hasil = classifier._heuristic_classify("Kartu Rencana Studi")

    assert hasil.label == "KRS"
    assert hasil.confidence == 0.85
    assert hasil.is_valid is False


# ==========================================
# 6. Pengujian Async classify_document (Terintegrasi dengan Keyword Guard)
# ==========================================
def _setup_mock_onnx_dan_tokenizer(monkeypatch, logits_list):
    mock_session = MagicMock()
    mock_session.run.return_value = [np.array([logits_list], dtype=np.float32)]
    monkeypatch.setattr(classifier, "_load_session", lambda: mock_session)

    mock_tokenizer = MagicMock(
        return_value={
            "input_ids": np.ones((1, 512), dtype=np.int64),
            "attention_mask": np.ones((1, 512), dtype=np.int64),
        }
    )
    monkeypatch.setattr(classifier, "_get_tokenizer", lambda: mock_tokenizer)
    return mock_session


@pytest.mark.asyncio
async def test_classify_document_onnx_cocok_keyword(monkeypatch):
    # Index 1 ("KHS") tertinggi, dan teks memang mengandung "Kartu Hasil Studi"
    _setup_mock_onnx_dan_tokenizer(monkeypatch, [0.1, 5.0, 0.2, 0.1])

    hasil = await classifier.classify_document("Kartu Hasil Studi Mahasiswa Semester 4")
    assert hasil.label == "KHS"
    assert hasil.confidence > 0.95
    assert hasil.is_valid is True


@pytest.mark.asyncio
async def test_classify_document_onnx_ditolak_keyword_guard(monkeypatch):
    # Index 0 ("KRS") tertinggi, tapi teks bukan dokumen akademik -> ditolak ("Lainnya", is_valid=False)
    _setup_mock_onnx_dan_tokenizer(monkeypatch, [5.0, 0.1, 0.1, 0.1])

    hasil = await classifier.classify_document("Struk belanja indomaret total Rp 45.000")
    assert hasil.label == "Lainnya"
    assert hasil.is_valid is False


@pytest.mark.asyncio
async def test_classify_document_onnx_dikoreksi_keyword_guard(monkeypatch):
    # Index 4 di luar batas labels (label_name=None), tapi teks mengandung "Kartu Rencana Studi"
    _setup_mock_onnx_dan_tokenizer(monkeypatch, [0.1, 0.1, 0.1, 0.1, 9.0])

    hasil = await classifier.classify_document("Kartu Rencana Studi Tahun Ajaran 2026")
    assert hasil.label == "KRS"
    assert hasil.is_valid is True


@pytest.mark.asyncio
async def test_classify_document_onnx_error_fallback_heuristik(monkeypatch):
    mock_session = _setup_mock_onnx_dan_tokenizer(monkeypatch, [0.1, 0.1, 0.1, 0.1])
    mock_session.run.side_effect = RuntimeError("ONNX runtime crash")

    hasil = await classifier.classify_document("Piagam Penghargaan Peserta")
    assert hasil.label == "Sertifikat"
    assert hasil.confidence == 0.80
    assert hasil.is_valid is True


@pytest.mark.asyncio
async def test_classify_document_tanpa_session_fallback_heuristik(monkeypatch):
    monkeypatch.setattr(classifier, "_load_session", lambda: None)

    hasil = await classifier.classify_document("Kartu Rencana Studi Mahasiswa")
    assert hasil.label == "KRS"
    assert hasil.confidence == 0.85
    assert hasil.is_valid is True

"""Klasifikasi dokumen akademik pakai IndoBERT (ONNX).

Model ``models/model.onnx`` adalah classifier IndoBERT yang sudah di-fine
tune untuk dokumen akademik Indonesia (KRS / KHS / Transkrip /
Sertifikat / Lainnya).

Pipeline::

    teks → _features (placeholder) → ONNX runtime → softmax → label

Tokenizer bawaan tidak disertakan di repo (vendor model menyediakannya
terpisah). Fungsi ``_features`` saat ini adalah placeholder deterministik
— ketika tokenizer + model utuh tersedia, ganti implementasi
``_features`` saja. Signature dan return type HARUS konsisten
(input str → np.ndarray shape ``[1, N]``).
"""

from __future__ import annotations

import logging
import os
os.environ.setdefault("TRANSFORMERS_VERBOSITY", "error")
import threading
from dataclasses import dataclass
from pathlib import Path
import numpy as np
from transformers import AutoTokenizer

from app.core.config import settings

logger = logging.getLogger(__name__)

TOKENIZER_NAME = "indobenchmark/indobert-base-p1"
_tokenizer = None

def _get_tokenizer():
    global _tokenizer
    if _tokenizer is None:
        _tokenizer = AutoTokenizer.from_pretrained(TOKENIZER_NAME)
    return _tokenizer

# Label PRD: KRS, KHS, Sertifikat, Transkrip, Lainnya.
# Index urutan ini HARUS cocok dengan urutan kelas saat model dilatih.
LABELS: list[str] = ["KRS", "KHS", "Transkrip", "Sertifikat"]

# Tambahkan konstanta keyword ini di bagian atas app/core/classifier.py (di bawah LABELS)
CATEGORY_KEYWORDS: dict[str, list[str]] = {
    "KRS": [
        "kartu rencana studi",
        "rencana studi",
        "krs",
        "sks yang diambil",
        "mata kuliah yang ditempuh",
    ],
    "KHS": [
        "kartu hasil studi",
        "hasil studi",
        "khs",
        "indeks prestasi semester",
        "ips",
        "nilai semester",
    ],
    "Transkrip": [
        "transkrip nilai",
        "transkrip akademik",
        "transkrip sementara",
        "transkrip",
        "indeks prestasi kumulatif",
        "ipk",
    ],
    "Sertifikat": [
        "sertifikat",
        "certificate",
        "piagam",
        "diberikan kepada",
        "telah mengikuti",
        "workshop",
        "pelatihan",
        "bimbingan teknis",
        "bimtek",
        "seminar",
    ],
}


def _verify_and_refine_with_keywords(
    text: str,
    model_label: Optional[str],
    model_confidence: float,
) -> ClassificationResult:
    """Lapis verifikasi kedua berbasis keyword OCR setelah inferensi model.

    - Jika teks OCR tidak mengandung keyword dari 4 kategori akademik,
      tolak sebagai bukan dokumen akademik (is_valid=False).
    - Jika mengandung keyword tapi prediksi model salah kelas, koreksi
      label mengikuti keyword yang cocok.
    """
    t = (text or "").lower()
    matched_labels: list[str] = []

    for category, keywords in CATEGORY_KEYWORDS.items():
        if any(kw in t for kw in keywords):
            matched_labels.append(category)

    # Tidak ada satupun keyword dari KRS / KHS / Transkrip / Sertifikat
    if not matched_labels:
        logger.info(
            "Keyword guard: ditolak (tidak ada keyword akademik). Prediksi awal model=%s (%.2f)",
            model_label,
            model_confidence,
        )
        return ClassificationResult(
            label="Lainnya",
            confidence=round(model_confidence, 4),
            is_valid=False,
        )

    # Prediksi model cocok dengan salah satu keyword yang ditemukan di teks OCR
    if model_label in matched_labels:
        return ClassificationResult(
            label=model_label,
            confidence=round(model_confidence, 4),
            is_valid=True,
        )

    # Model salah tebak kelas, koreksi menggunakan kategori keyword pertama yang cocok
    corrected_label = matched_labels[0]
    logger.info(
        "Keyword guard: koreksi label model '%s' (%.2f) -> '%s' berdasarkan kecocokan teks OCR",
        model_label,
        model_confidence,
        corrected_label,
    )
    # Gunakan confidence moderat (mis. 0.75 atau sesuai threshold) agar tetap valid
    refined_conf = max(round(model_confidence, 4), settings.CLASSIFIER_CONFIDENCE_THRESHOLD)
    return ClassificationResult(
        label=corrected_label,
        confidence=refined_conf,
        is_valid=True,
    )


@dataclass
class ClassificationResult:
    label: Optional[str]
    confidence: float
    is_valid: bool  # True kalau label bukan "Lainnya" dan confidence >= threshold


_session = None
_session_lock = threading.Lock()
_last_warn_ts: float = 0.0
# Pesan warning "model gagal load" hanya dicetak sekali per
# ``_WARN_COOLDOWN_SEC`` detik supaya tidak spam log saat fallback
# heuristik dipakai terus-menerus.
_WARN_COOLDOWN_SEC = 60.0


def _resolve_model_path() -> Path:
    folder = Path(settings.MODELS_FOLDER)
    if not folder.is_absolute():
        backend_root = Path(__file__).resolve().parent.parent.parent
        folder = (backend_root / settings.MODELS_FOLDER).resolve()
    return folder / settings.CLASSIFIER_MODEL_FILE


def _load_session():
    """Coba load model ONNX; kalau gagal, log satu warning per cooldown.

    Model butuh ``model.onnx.data`` (external weights) yang biasanya
    tidak di-commit ke repo. Kalau file itu belum ada, kita fallback
    ke ``_heuristic_classify`` di pemanggil."""
    global _session, _last_warn_ts
    if _session is not None:
        return _session

    with _session_lock:
        if _session is not None:
            return _session
        try:
            import onnxruntime as ort

            model_path = _resolve_model_path()
            if not model_path.exists():
                raise FileNotFoundError(f"Model ONNX tidak ditemukan di {model_path}")

            sess_options = ort.SessionOptions()
            sess_options.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
            # Pre-load ke RAM/VRAM sekali jalan; sesuai PRD ("pre-loaded in RAM/VRAM").
            _session = ort.InferenceSession(
                str(model_path),
                sess_options=sess_options,
                providers=["CPUExecutionProvider"],
            )
            logger.info("IndoBERT ONNX loaded: %s", model_path)
        except Exception as exc:
            import time as _t
            now = _t.time()
            if now - _last_warn_ts > _WARN_COOLDOWN_SEC:
                logger.warning(
                    "Model klasifikasi ONNX gagal di-load (%s). "
                    "Fallback ke heuristik keyword. Letakkan 'model.onnx.data' "
                    "di folder models/ untuk mengaktifkan IndoBERT.",
                    type(exc).__name__,
                )
                _last_warn_ts = now
            _session = None
    return _session


def _features(text: str) -> np.ndarray:
    """Fallback feature extractor kalau model tidak punya tokenizer internal.

    Mengembalikan vector fitur sederhana: rata-rata embedding char-level
    yang dipetakan ke ruang acak deterministik. Ini BUKAN IndoBERT
    sebenarnya — tapi cukup untuk memberi kita alur kerja yang benar.

    Kalau model Anda menggunakan tokenizer berbeda, replace fungsi ini
    dengan pipeline tokenizer + embedding yang sesuai. Yang penting:
    signature (str → np.ndarray shape [1, N]) harus konsisten."""
    chars = (text or "").lower()[: settings.CLASSIFIER_MAX_CHARS]
    # 26 huruf + spasi + beberapa simbol umum = dimensi 32.
    dim = 32
    vec = np.zeros(dim, dtype=np.float32)
    for c in chars:
        idx = ord(c) % dim
        vec[idx] += 1.0
    if np.sum(vec) > 0:
        vec = vec / np.sum(vec)
    return vec.reshape(1, -1)


async def classify_document(text: str) -> ClassificationResult:
    """Klasifikasikan teks OCR menjadi label akademik dengan pengecekan berlapis
    (IndoBERT ONNX + Verifikasi Keyword OCR)."""
    session = _load_session()
    if session is not None:
        try:
            tokenizer = _get_tokenizer()
            tokens = tokenizer(
                text,
                max_length=512,
                padding="max_length",
                truncation=True,
                return_tensors="np",
            )

            feed = {
                "input_ids": tokens["input_ids"].astype(np.int64),
                "attention_mask": tokens["attention_mask"].astype(np.int64),
            }

            outputs = session.run(None, feed)
            logits = outputs[0][0]

            exp_logits = np.exp(logits - np.max(logits))
            probs = exp_logits / np.sum(exp_logits)

            idx = int(np.argmax(probs))
            confidence = float(probs[idx])

            labels = ["KRS", "KHS", "Transkrip", "Sertifikat"]
            label_name = labels[idx] if idx < len(labels) else None

            # Pengecekan berlapis: verifikasi hasil model dengan keyword teks OCR
            return _verify_and_refine_with_keywords(text, label_name, confidence)

        except Exception:
            logger.exception("Inferensi klasifikasi gagal, fallback ke heuristik")

    return _heuristic_classify(text)


def _heuristic_classify(text: str) -> ClassificationResult:
    """Klasifikasi berbasis kata kunci untuk teks berbahasa Indonesia.

    Dipakai sebagai fallback ketika model ONNX tidak tersedia (mis. file
    ``model.onnx.data`` eksternal belum disalin ke ``models/``). Bukan
    seakurat model sungguhan, tapi cukup untuk membedakan dokumen
    akademik dari noise / unduhan non-akademik."""
    if not text or not text.strip():
        return ClassificationResult(label=None, confidence=0.0, is_valid=False)

    # Urutan dicek dari paling spesifik → paling umum. Keyword pertama
    # yang match menang supaya tidak ada tumpang tindih.
    rules: list[tuple[str, list[str], float]] = [
        ("KRS", [
            "kartu rencana studi",
            "rencana studi",
            "krs",
        ], 0.85),
        ("KHS", [
            "kartu hasil studi",
            "hasil studi",
            "khs",
            "nilai semester",
        ], 0.85),
        ("Transkrip", [
            "transkrip nilai",
            "transkrip",
            "indeks prestasi kumulatif",
            "ipk",
        ], 0.85),
        ("Sertifikat", [
            "sertifikat",
            "certificate",
            "piagam",
            "penyelesaian",
            "workshop",
            "pelatihan",
            "bimbingan teknis",
            "bimtek",
        ], 0.80),
    ]

    t = text.lower()
    best_label = None
    best_score = 0.0
    for label, kws, base_conf in rules:
        for kw in kws:
            if kw in t:
                if base_conf > best_score:
                    best_score = base_conf
                    best_label = label
                break

    is_valid = best_label != None and best_score >= settings.CLASSIFIER_CONFIDENCE_THRESHOLD
    return ClassificationResult(label=best_label, confidence=best_score, is_valid=is_valid)


def warmup() -> None:
    """Panggil sekali saat startup supaya model sudah di RAM sebelum request pertama."""
    _load_session()
    try:
        _get_tokenizer()
    except Exception:
        logger.exception("Gagal pre-load tokenizer saat warmup")


def reset_session() -> None:
    """Invalidate cached ONNX session.

    Dipanggil oleh endpoint admin setelah upload model baru di disk,
    supaya request klasifikasi berikutnya me-reload model dari ``models/``
    alih-alih memakai instance lama yang sudah cached di RAM.

    Aman dipanggil concurrent: lock + double-check pattern supaya kalau
    ada request klasifikasi yang sedang _load_session(), dia akan selesai
    dulu sebelum _session di-set ke None (kasus sebaliknya juga aman —
    yang penting next call akan trigger fresh load).
    """
    global _session
    with _session_lock:
        logger.info("Reset classifier session — model berikutnya akan di-reload dari disk.")
        _session = None


def get_model_health() -> dict:
    """Cek status model ONNX & tokenizer di RAM untuk endpoint /health."""
    model_path = _resolve_model_path()
    is_loaded = _session is not None
    return {
        "status": "loaded" if is_loaded else "fallback_heuristic",
        "onnx_loaded": is_loaded,
        "tokenizer_loaded": _tokenizer is not None,
        "model_path": str(model_path),
    }
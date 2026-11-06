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
    """Klasifikasikan teks OCR menjadi label akademik.

    Aman dipanggil dari RAM-First engine: kalau model ONNX gagal di-load
    (mis. file ``model.onnx.data`` belum ada), classifier fallback ke
    heuristik kata kunci sehingga sistem tetap bisa memproses dokumen."""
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

            # Buat dictionary persis sesuai input ONNX: input_ids & attention_mask
            feed = {
                "input_ids": tokens["input_ids"].astype(np.int64),
                "attention_mask": tokens["attention_mask"].astype(np.int64),
            }

            # Jalankan inferensi ONNX
            outputs = session.run(None, feed)
            logits = outputs[0][0]  # Ambil logits dimensi pertama

            # Hitung probabilitas menggunakan softmax
            exp_logits = np.exp(logits - np.max(logits))
            probs = exp_logits / np.sum(exp_logits)

            idx = int(np.argmax(probs))
            confidence = float(probs[idx])
            
            # Map index ke nama label (sesuaikan urutan list label Anda)
            labels = ["KRS", "KHS", "Transkrip", "Sertifikat"]
            label_name = labels[idx] if idx < len(labels) else None

            return ClassificationResult(
                label=label_name,
                confidence=round(confidence, 4),
                is_valid=True,
            )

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

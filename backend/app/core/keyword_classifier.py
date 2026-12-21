"""Engine klasifikasi berbasis keyword pada hasil OCR.

Mode ``KEYWORD`` berbeda dari model IndoBERT: di sini penilaian murni dari
teks OCR. Setiap kategori punya daftar keyword, dan dokumen dinilai dengan
**persentase keyword kategori itu yang ditemukan** di teks OCR.

Contoh: kategori "Kartu Keluarga" punya 5 keyword. Kalau 3-nya cocok,
persennya = 60%. Kategori dengan persentase tertinggi yang menang, selama
persentase itu ≥ ambang minimum user (default 40%).

Kategori sistem (KRS / KHS / Transkrip / Sertifikat) **tetap ikut dinilai**
dengan keyword bawaannya. Kalau user membuat kategori dengan nama yang sama
persis, keyword user itu menggantikan keyword sistem kategori tersebut.

Modul ini murni fungsi (tanpa I/O) supaya gampang diuji.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Dict, List, Optional, Sequence

#: Nama kategori bawaan sistem + keyword default-nya.
#:
#: Disalin dari ``app.core.classifier.CATEGORY_KEYWORDS`` supaya modul ini
#: tidak bergantung pada model ONNX (yang butuh transformers/onnxruntime) —
#: dengan begitu endpoint "tes klasifikasi" tetap bisa jalan walau model
#:belum terpasang di server.
SYSTEM_CATEGORY_KEYWORDS: Dict[str, List[str]] = {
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

#: Nama kategori sistem (urutan tetap, dipakai juga untuk Drive folder).
SYSTEM_CATEGORY_NAMES: List[str] = list(SYSTEM_CATEGORY_KEYWORDS.keys())


def normalize_text(text: str) -> str:
    """Turunkan teks ke bentuk yang stabil untuk pencocokan keyword.

    - huruf kecil
    - spasi berulang dirapatkan
    - non-alphanumeric (selain spasi) diganti spasi

    Jadi "Kartu Rencana Studi (KRS)" → "kartu rencana studi krs".
    """
    lowered = (text or "").lower()
    cleaned = re.sub(r"[^a-z0-9\s]+", " ", lowered)
    return re.sub(r"\s+", " ", cleaned).strip()


def normalize_keyword(keyword: str) -> str:
    """Normalisasi satu keyword dengan aturan yang sama seperti teks."""
    return normalize_text(keyword)


def build_keyword_index(
    custom_categories: Optional[Sequence["CustomCategorySpec"]] = None,
) -> Dict[str, List[str]]:
    """Bangun peta ``nama kategori → keyword aktif``.

    Mulai dari keyword sistem, lalu timpa dengan kategori custom user yang
    namanya sama persis (case-insensitive). Kategori custom dengan nama
    baru ikut ditambahkan.

    Keyword kosong dibuang; keyword duplikat (case-insensitive) dirapikan.
    """
    merged: Dict[str, List[str]] = {
        name: list(kws) for name, kws in SYSTEM_CATEGORY_KEYWORDS.items()
    }
    # Peta nama → nama canonical, supaya "krs" dari user menimpa "KRS".
    canonical_by_lower: Dict[str, str] = {n.lower(): n for n in merged}

    for cat in custom_categories or []:
        if not cat.is_active:
            continue
        raw_name = (cat.nama or "").strip()
        if not raw_name:
            continue
        name = canonical_by_lower.get(raw_name.lower(), raw_name)
        keywords = [k for k in (normalize_keyword(kw) for kw in cat.keywords or []) if k]
        # Keyword custom SELALU menggantikan keyword sistem untuk kategori
        # yang namanya sama — walau hanya sebagian keyword yang diisi user.
        merged[name] = keywords
        canonical_by_lower.setdefault(name.lower(), name)

    return merged


@dataclass
class CustomCategorySpec:
    """Spesifikasi kategori custom (dipakai engine & CRUD)."""

    nama: str
    keywords: List[str] = field(default_factory=list)
    is_active: bool = True


@dataclass
class CategoryScore:
    """Hasil penilaian satu kategori terhadap teks OCR."""

    nama: str
    persen: float
    keyword_cocok: List[str]
    total_keyword: int

    @property
    def jumlah_kocok(self) -> int:
        return len(self.keyword_cocok)


@dataclass
class KeywordClassificationResult:
    """Hasil klasifikasi keyword untuk satu dokumen."""

    label: Optional[str]
    confidence: float
    is_valid: bool
    skor_per_kategori: List[CategoryScore]
    keyword_cocok: List[str]
    alasan: str

    def rincian_dict(self) -> List[dict]:
        """Versi serializable (untuk disimpan ke DB / dikirim ke frontend)."""
        return [
            {
                "nama": s.nama,
                "persen": round(s.persen, 2),
                "keyword_cocok": s.keyword_cocok,
                "total_keyword": s.total_keyword,
            }
            for s in self.skor_per_kategori
        ]


def score_categories(
    text: str,
    keyword_index: Dict[str, List[str]],
) -> List[CategoryScore]:
    """Nilai setiap kategori terhadap teks; urut dari persentase tertinggi.

    Persentase = (jumlah keyword yang ditemukan / total keyword kategori) × 100.

    Kategori tanpa keyword aktif **tidak** ikut dinilai (persen 0, tidak
    ada keyword cocok) — supaya kategori kosong tidak "_menang_" dengan
    sendirinya.
    """
    haystack = normalize_text(text)
    scores: List[CategoryScore] = []

    for nama, keywords in keyword_index.items():
        cleaned = [k for k in (normalize_keyword(kw) for kw in keywords or []) if k]
        if not cleaned:
            continue
        cocok = [k for k in cleaned if k in haystack]
        persen = (len(cocok) / len(cleaned)) * 100.0
        scores.append(
            CategoryScore(
                nama=nama,
                persen=persen,
                keyword_cocok=cocok,
                total_keyword=len(cleaned),
            )
        )

    # Persentase tertinggi dulu; seri dipecah dengan jumlah keyword cocok
    # lebih banyak, lalu nama kategori (stabil).
    scores.sort(key=lambda s: (-s.persen, -s.jumlah_kocok, s.nama))
    return scores


def classify_by_keywords(
    text: str,
    custom_categories: Optional[Sequence[CustomCategorySpec]] = None,
    min_percent: float = 40.0,
) -> KeywordClassificationResult:
    """Klasifikasi dokumen dari teks OCR purely berdasarkan keyword.

    Kategori dengan persentase keyword tertinggi yang jadi label. Dokumen
    dianggap valid kalau persentase teratas ≥ ``min_percent``.

    Kalau tidak ada kategori yang mencapai ambang, dokumen tidak valid
    (label tetap diisi kategori teratas supaya user bisa Koreksi manual).
    """
    index = build_keyword_index(custom_categories)
    scores = score_categories(text, index)

    if not scores:
        return KeywordClassificationResult(
            label=None,
            confidence=0.0,
            is_valid=False,
            skor_per_kategori=[],
            keyword_cocok=[],
            alasan="Tidak ada kategori aktif yang bisa dinilai.",
        )

    terbaik = scores[0]
    # Hebat — dokumen dianggap tidak valid kalau tidak ada keyword sama
    # sekali yang cocok di kategori mana pun.
    if terbaik.jumlah_kocok == 0:
        return KeywordClassificationResult(
            label=terbaik.nama,
            confidence=0.0,
            is_valid=False,
            skor_per_kategori=scores,
            keyword_cocok=[],
            alasan=(
                "Tidak ada keyword yang ditemukan pada teks OCR. "
                f"Ambang minimum {min_percent:.0f}%."
            ),
        )

    if terbaik.persen >= min_percent:
        return KeywordClassificationResult(
            label=terbaik.nama,
            confidence=round(terbaik.persen / 100.0, 4),
            is_valid=True,
            skor_per_kategori=scores,
            keyword_cocok=terbaik.keyword_cocok,
            alasan=(
                f"{terbaik.nama} cocok {terbaik.persen:.0f}% "
                f"({terbaik.jumlah_kocok}/{terbaik.total_keyword} keyword)."
            ),
        )

    return KeywordClassificationResult(
        label=terbaik.nama,
        confidence=round(terbaik.persen / 100.0, 4),
        is_valid=False,
        skor_per_kategori=scores,
        keyword_cocok=terbaik.keyword_cocok,
        alasan=(
            f"Kecocokan tertinggi {terbaik.persen:.0f}% "
            f"di bawah ambang {min_percent:.0f}% — perlu ditinjau."
        ),
    )

"""Skema payload endpoint klasifikasi custom."""

from __future__ import annotations

from typing import List, Optional

from pydantic import BaseModel, Field, field_validator


class KategoriCustomIn(BaseModel):
    """Payload untuk membuat / mengubah kategori custom milik user."""

    nama: str = Field(min_length=1, max_length=100)
    keywords: List[str] = Field(default_factory=list)
    is_active: bool = True

    @field_validator("nama")
    @classmethod
    def _nama_bersih(cls, v: str) -> str:
        cleaned = (v or "").strip()
        if not cleaned:
            raise ValueError("Nama kategori tidak boleh kosong.")
        return cleaned

    @field_validator("keywords")
    @classmethod
    def _keywords_bersih(cls, v: List[str]) -> List[str]:
        """Buang keyword kosong & duplikat, samakan kapitalisasi."""
        seen: set[str] = set()
        out: List[str] = []
        for raw in v or []:
            kw = (raw or "").strip()
            if not kw:
                continue
            key = kw.lower()
            if key in seen:
                continue
            seen.add(key)
            out.append(kw)
        return out


class KategoriCustomOut(BaseModel):
    """Satu kategori custom milik user."""

    id: str
    nama: str
    keywords: List[str] = Field(default_factory=list)
    is_active: bool = True
    created_at: Optional[str] = None
    updated_at: Optional[str] = None


class KlasifikasiSettingsIn(BaseModel):
    """Payload untuk mengubah mode klasifikasi milik user."""

    mode: str = Field(default="MODEL")
    min_keyword_percent: float = Field(default=40.0, ge=1.0, le=100.0)

    @field_validator("mode")
    @classmethod
    def _mode_valid(cls, v: str) -> str:
        mode = (v or "").strip().upper()
        if mode not in ("MODEL", "KEYWORD"):
            raise ValueError("Mode harus 'MODEL' atau 'KEYWORD'.")
        return mode


class KlasifikasiSettingsOut(BaseModel):
    """Preferensi klasifikasi milik user."""

    mode: str = "MODEL"
    min_keyword_percent: float = 40.0
    kategori_custom_count: int = 0
    kategori_aktif_count: int = 0
    total_keyword: int = 0
    mode_label: str = ""


class TesKlasifikasiIn(BaseModel):
    """Payload untuk mencoba klasifikasi keyword terhadap teks contoh."""

    teks: str = Field(min_length=1)
    min_keyword_percent: Optional[float] = Field(default=None, ge=1.0, le=100.0)


class SkorKategoriOut(BaseModel):
    """Perolehan satu kategori dalam tes klasifikasi."""

    nama: str
    persen: float
    keyword_cocok: List[str] = Field(default_factory=list)
    total_keyword: int = 0


class TesKlasifikasiOut(BaseModel):
    """Hasil tes klasifikasi keyword."""

    label: Optional[str] = None
    confidence: float = 0.0
    is_valid: bool = False
    alasan: str = ""
    keyword_cocok: List[str] = Field(default_factory=list)
    skor_per_kategori: List[SkorKategoriOut] = Field(default_factory=list)
    min_keyword_percent: float = 40.0

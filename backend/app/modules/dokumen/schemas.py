"""Pydantic schemas untuk API dokumen."""
from __future__ import annotations

import uuid
from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field


# ── Dokumen ────────────────────────────────────────────────────────────────
class DokumenTagIn(BaseModel):
    nama_tag: str = Field(min_length=1, max_length=60)


class DokumenOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    id_user: uuid.UUID
    # Nullable: dokumen PERLU_TINJAUAN belum punya label final.
    id_label_final: Optional[int] = None
    nama_file_asli: str
    nama_file_sistem: str
    path_minio: str
    tipe_file: str
    ukuran_byte: int
    # Status pipeline (lihat backend/app/core/status.py):
    # MENUNGGU | DIPROSES | TERKLASIFIKASI | PERLU_TINJAUAN | DIHAPUS.
    status: str
    sumber_upload: str
    waktu_upload: datetime
    is_deleted: bool
    waktu_hapus: Optional[datetime] = None
    label_nama: Optional[str] = None
    # Nama label hasil prediksi AI — dipakai untuk badge "prediksi:
    # KRS" pada dokumen PERLU_TINJAUAN supaya user lihat tebakan awal.
    label_prediksi_nama: Optional[str] = None
    tags: List[str] = []
    ocr_akurasi: Optional[float] = None


class DokumenUpdate(BaseModel):
    """F-DOC-04: edit metadata (display name + label + tags)."""
    nama_file_sistem: Optional[str] = Field(default=None, min_length=1, max_length=255)
    id_label_final: Optional[int] = None
    tags: Optional[List[str]] = None


class DokumenUploadResponse(BaseModel):
    """F-UPL-01: 201 Created untuk web upload sukses."""
    model_config = ConfigDict(from_attributes=True)

    dokumen: DokumenOut
    compressed_size: int
    original_size: int
    confidence: float
    label: str
    # Status akhir dokumen setelah engine selesai:
    # TERKLASIFIKASI (langsung tampil di halaman Dokumen) atau
    # PERLU_TINJAUAN (tertahan di halaman Upload).
    status: str


class ExtensionUploadResponse(BaseModel):
    """F-UPL-02: silent 200 untuk ekstensi. ``accepted=False`` saat di-ignore."""
    accepted: bool
    reason: Optional[str] = None
    dokumen: Optional[DokumenOut] = None


class DokumenListResponse(BaseModel):
    items: List[DokumenOut]
    total: int
    skip: int
    limit: int


# ── Label & Tag ───────────────────────────────────────────────────────────
class LabelOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id_label: int
    nama_label: str


class TagOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id_tag: int
    nama_tag: str


# ── Search ────────────────────────────────────────────────────────────────
class SearchResult(BaseModel):
    id: uuid.UUID
    nama_file_sistem: str
    nama_file_asli: str
    label_nama: str
    tipe_file: str
    waktu_upload: datetime
    snippet: Optional[str] = None  # cuplikan teks match dari FTS


# ── Dashboard ─────────────────────────────────────────────────────────────
class CategoryStat(BaseModel):
    label: str
    count: int
    total_bytes: int


class StorageStat(BaseModel):
    used_bytes: int
    quota_bytes: int
    used_pct: float
    file_count: int


class SendOtpIn(BaseModel):
    email: EmailStr


class VerifyOtpIn(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


class ResetPasswordIn(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)
    new_password: str = Field(min_length=8, max_length=128)
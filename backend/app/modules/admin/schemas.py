"""Pydantic schemas untuk endpoint /api/admin/*.

Semua schema di sini dipakai oleh ``admin/router.py``. Tidak depend
dengan modul lain — kalau ada perubahan, sesuaikan dengan types di
``frontend/src/api/endpoints/api.service.ts``.
"""

from __future__ import annotations

from datetime import datetime
from typing import List, Optional

from pydantic import BaseModel, Field


# ── Storage monitor ────────────────────────────────────────────────────
class StorageOverview(BaseModel):
    """Agregat total storage sistem.

    ``total_used_reported`` = SUM(users_arsip.penyimpanan_terpakai_byte)
    — angka kumulatif-inkremental (naik tiap upload, tidak turun saat
    soft-delete).

    ``total_used_live`` = SUM(dokumen.ukuran_byte WHERE is_deleted=false)
    — angka "live" yang merepresentasikan file benar-benar tersimpan.
    Drift antara dua angka biasanya = bytes dari dokumen yang sudah
    di-soft-delete tapi counter usage-nya belum di-recompute.
    """

    user_count: int
    total_used_reported: int
    total_used_live: int
    total_quota: int
    total_docs: int
    total_dihapus: int


class UserStorageRow(BaseModel):
    id: str
    nama: str
    email: str
    is_active: bool
    used_reported: int
    used_live: int
    quota: int
    pct: float
    doc_count: int
    api_key_count: int


class StatusDistribution(BaseModel):
    status: str
    count: int


# ── User management ────────────────────────────────────────────────────
class UserSummary(BaseModel):
    id: str
    nama: str
    email: str
    is_active: bool
    kuota_penyimpanan_byte: int
    penyimpanan_terpakai_byte: int
    created_at: datetime


class UserDetail(UserSummary):
    doc_count: int
    api_key_count: int
    last_upload_at: Optional[datetime] = None


class QuotaUpdateIn(BaseModel):
    """Patch body untuk set kuota baru. Cap 10 TB supaya typo tidak bikin
    storage dialokasikan tak terbatas."""

    kuota_penyimpanan_byte: int = Field(..., ge=0, le=10 * 1024**4)


# ── API key admin ──────────────────────────────────────────────────────
class ApiKeyAdminOut(BaseModel):
    id_api_key: int
    id_user: str
    user_email: str
    user_nama: str
    is_active: bool
    created_at: datetime
    last_used_at: Optional[datetime] = None


class ApiKeyBulkCreateIn(BaseModel):
    user_ids: List[str] = Field(..., min_length=1, max_length=100)


class ApiKeyBulkCreatedOut(BaseModel):
    user_id: str
    user_email: str
    id_api_key: int
    plain_key: str
    created_at: datetime


# ── Password reset ─────────────────────────────────────────────────────
class PasswordResetOut(BaseModel):
    user_id: str
    new_password: str


# ── Model files ────────────────────────────────────────────────────────
class ModelFileInfo(BaseModel):
    filename: str
    exists: bool
    size_bytes: int
    mtime: Optional[datetime] = None


class ModelStatusOut(BaseModel):
    files: List[ModelFileInfo]
    session_loaded: bool

"""CRUD untuk konfigurasi klasifikasi custom per-user."""

from __future__ import annotations

import uuid
from typing import List, Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.klasifikasi import models as m
from app.core.keyword_classifier import CustomCategorySpec


async def get_settings(
    db: AsyncSession, user_id: uuid.UUID
) -> Optional[m.UserClassificationSettings]:
    """Ambar baris preferensi user; ``None`` kalau belum pernah diset."""
    res = await db.execute(
        select(m.UserClassificationSettings).where(
            m.UserClassificationSettings.id_user == user_id
        )
    )
    return res.scalar_one_or_none()


async def upsert_settings(
    db: AsyncSession,
    user_id: uuid.UUID,
    mode: str,
    min_keyword_percent: float,
) -> m.UserClassificationSettings:
    """Buat atau perbarui preferensi klasifikasi user."""
    row = await get_settings(db, user_id)
    if row is None:
        row = m.UserClassificationSettings(id_user=user_id)
        db.add(row)
    row.mode = mode
    row.min_keyword_percent = min_keyword_percent
    await db.flush()
    return row


async def list_categories(
    db: AsyncSession, user_id: uuid.UUID
) -> List[m.UserCustomCategory]:
    """Semua kategori custom milik user (aktif maupun nonaktif)."""
    res = await db.execute(
        select(m.UserCustomCategory)
        .where(m.UserCustomCategory.id_user == user_id)
        .order_by(m.UserCustomCategory.nama)
    )
    return list(res.scalars().all())


async def get_category(
    db: AsyncSession, user_id: uuid.UUID, category_id: uuid.UUID
) -> Optional[m.UserCustomCategory]:
    """Ambil satu kategori custom milik user (dibatasi owner-nya)."""
    res = await db.execute(
        select(m.UserCustomCategory).where(
            m.UserCustomCategory.id_user == user_id,
            m.UserCustomCategory.id == category_id,
        )
    )
    return res.scalar_one_or_none()


async def create_category(
    db: AsyncSession,
    user_id: uuid.UUID,
    nama: str,
    keywords: List[str],
    is_active: bool = True,
) -> m.UserCustomCategory:
    """Buat kategori custom baru untuk user."""
    row = m.UserCustomCategory(
        id_user=user_id,
        nama=nama,
        keywords=list(keywords),
        is_active=is_active,
    )
    db.add(row)
    await db.flush()
    return row


async def update_category(
    db: AsyncSession,
    row: m.UserCustomCategory,
    nama: Optional[str] = None,
    keywords: Optional[List[str]] = None,
    is_active: Optional[bool] = None,
) -> m.UserCustomCategory:
    """Perbarui field kategori custom yang sudah ada."""
    if nama is not None:
        row.nama = nama
    if keywords is not None:
        row.keywords = list(keywords)
    if is_active is not None:
        row.is_active = is_active
    await db.flush()
    return row


async def delete_category(db: AsyncSession, row: m.UserCustomCategory) -> None:
    """Hapus kategori custom milik user."""
    await db.delete(row)
    await db.flush()


async def category_exists(
    db: AsyncSession, user_id: uuid.UUID, nama: str, exclude_id: Optional[uuid.UUID] = None
) -> bool:
    """Cek apakah nama kategori sudah dipakai user (case-insensitive)."""
    res = await db.execute(
        select(m.UserCustomCategory).where(m.UserCustomCategory.id_user == user_id)
    )
    target = nama.strip().lower()
    for row in res.scalars().all():
        if exclude_id is not None and row.id == exclude_id:
            continue
        if row.nama.strip().lower() == target:
            return True
    return False


async def build_specs(
    db: AsyncSession, user_id: uuid.UUID
) -> List[CustomCategorySpec]:
    """Konversi baris DB → spesifikasi untuk engine keyword."""
    rows = await list_categories(db, user_id)
    return [
        CustomCategorySpec(
            nama=row.nama,
            keywords=list(row.keywords or []),
            is_active=row.is_active,
        )
        for row in rows
    ]


async def record_detail(
    db: AsyncSession,
    id_dokumen: uuid.UUID,
    id_user: uuid.UUID,
    mode: str,
    kategori_terpilih: Optional[str],
    persen_kecocokan: float,
    keyword_cocok: List[str],
    rincian_kategori: List[dict],
) -> m.DokumenKlasifikasiRincian:
    """Simpan jejak penilaian keyword untuk satu dokumen."""
    row = m.DokumenKlasifikasiRincian(
        id_dokumen=id_dokumen,
        id_user=id_user,
        mode=mode,
        kategori_terpilih=kategori_terpilih,
        persen_kecocokan=persen_kecocokan,
        keyword_cocok=list(keyword_cocok),
        rincian_kategori=list(rincian_kategori),
    )
    db.add(row)
    await db.flush()
    return row


async def get_detail(
    db: AsyncSession, id_dokumen: uuid.UUID
) -> Optional[m.DokumenKlasifikasiRincian]:
    """Ambil jejak klasifikasi keyword sebuah dokumen (kalau ada)."""
    res = await db.execute(
        select(m.DokumenKlasifikasiRincian).where(
            m.DokumenKlasifikasiRincian.id_dokumen == id_dokumen
        )
    )
    return res.scalar_one_or_none()

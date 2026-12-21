"""Router API untuk konfigurasi klasifikasi custom per-user.

Endpoint (prefix ``/api``):
- ``GET    /klasifikasi/settings``          — preferensi mode user
- ``PUT    /klasifikasi/settings``          — ubah mode + ambang persen
- ``GET    /klasifikasi/kategori``          — daftar kategori custom
- ``POST   /klasifikasi/kategori``          — buat kategori custom
- ``PATCH  /klasifikasi/kategori/{id}``     — ubah kategori custom
- ``DELETE /klasifikasi/kategori/{id}``     — hapus kategori custom
- ``POST   /klasifikasi/tes``               — coba klasifikasi keyword
- ``GET    /klasifikasi/rincian/{dokumen_id}`` — jejak keyword sebuah dokumen

Semua endpoint butuh user yang login (JWT web). Extension memakai API key,
jadi tidak bisa mengubah konfigurasi ini — hanya server yang menerapkannya
saat upload.
"""

from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.common.dependencies import CurrentUser, get_db, require_web_user
from app.modules.klasifikasi import crud
from app.core.keyword_classifier import (
    SYSTEM_CATEGORY_NAMES,
    classify_by_keywords,
)
from app.modules.klasifikasi.models import (
    DEFAULT_MIN_KEYWORD_PERCENT,
    MODE_KEYWORD,
    MODE_MODEL,
)
from app.modules.klasifikasi.schemas import (
    KategoriCustomIn,
    KategoriCustomOut,
    KlasifikasiSettingsIn,
    KlasifikasiSettingsOut,
    SkorKategoriOut,
    TesKlasifikasiIn,
    TesKlasifikasiOut,
)

router = APIRouter(tags=["klasifikasi"])

MODE_LABEL = {
    MODE_MODEL: "Base model sistem (IndoBERT)",
    MODE_KEYWORD: "Klasifikasi dari OCR + persentase keyword",
}


def _kategori_out(row) -> KategoriCustomOut:
    return KategoriCustomOut(
        id=str(row.id),
        nama=row.nama,
        keywords=list(row.keywords or []),
        is_active=row.is_active,
        created_at=row.created_at.isoformat() if row.created_at else None,
        updated_at=row.updated_at.isoformat() if row.updated_at else None,
    )


async def _settings_out(db: AsyncSession, user_id: uuid.UUID) -> KlasifikasiSettingsOut:
    row = await crud.get_settings(db, user_id)
    mode = row.mode if row else MODE_MODEL
    min_pct = row.min_keyword_percent if row else DEFAULT_MIN_KEYWORD_PERCENT
    cats = await crud.list_categories(db, user_id)
    aktif = [c for c in cats if c.is_active]
    return KlasifikasiSettingsOut(
        mode=mode,
        min_keyword_percent=min_pct,
        kategori_custom_count=len(cats),
        kategori_aktif_count=len(aktif),
        total_keyword=sum(len(c.keywords or []) for c in aktif),
        mode_label=MODE_LABEL.get(mode, mode),
    )


# ═══════════════════════════════════════════════════════════════════════════
# SETTINGS
# ═══════════════════════════════════════════════════════════════════════════
@router.get("/klasifikasi/settings", response_model=KlasifikasiSettingsOut)
async def get_settings(
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Preferensi klasifikasi milik user yang sedang login."""
    return await _settings_out(db, uuid.UUID(current.user_id))


@router.put("/klasifikasi/settings", response_model=KlasifikasiSettingsOut)
async def put_settings(
    payload: KlasifikasiSettingsIn,
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Ubah mode klasifikasi + ambang persentase minimum."""
    user_id = uuid.UUID(current.user_id)
    await crud.upsert_settings(
        db,
        user_id=user_id,
        mode=payload.mode,
        min_keyword_percent=payload.min_keyword_percent,
    )
    await db.commit()
    return await _settings_out(db, user_id)


# ═══════════════════════════════════════════════════════════════════════════
# KATEGORI CUSTOM
# ═══════════════════════════════════════════════════════════════════════════
@router.get("/klasifikasi/kategori", response_model=list[KategoriCustomOut])
async def get_kategori(
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Daftar kategori custom milik user."""
    rows = await crud.list_categories(db, uuid.UUID(current.user_id))
    return [_kategori_out(r) for r in rows]


@router.post(
    "/klasifikasi/kategori",
    response_model=KategoriCustomOut,
    status_code=status.HTTP_201_CREATED,
)
async def post_kategori(
    payload: KategoriCustomIn,
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Buat kategori custom baru."""
    user_id = uuid.UUID(current.user_id)
    if await crud.category_exists(db, user_id, payload.nama):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Kategori '{payload.nama}' sudah ada.",
        )
    row = await crud.create_category(
        db,
        user_id=user_id,
        nama=payload.nama,
        keywords=payload.keywords,
        is_active=payload.is_active,
    )
    await db.commit()
    return _kategori_out(row)


@router.patch("/klasifikasi/kategori/{kategori_id}", response_model=KategoriCustomOut)
async def patch_kategori(
    kategori_id: str,
    payload: KategoriCustomIn,
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Ubah nama / keyword / status aktif sebuah kategori custom."""
    user_id = uuid.UUID(current.user_id)
    try:
        cat_uuid = uuid.UUID(kategori_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="ID kategori tidak valid.")

    row = await crud.get_category(db, user_id, cat_uuid)
    if row is None:
        raise HTTPException(status_code=404, detail="Kategori tidak ditemukan.")

    if await crud.category_exists(db, user_id, payload.nama, exclude_id=cat_uuid):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Kategori '{payload.nama}' sudah ada.",
        )

    await crud.update_category(
        db,
        row,
        nama=payload.nama,
        keywords=payload.keywords,
        is_active=payload.is_active,
    )
    await db.commit()
    return _kategori_out(row)


@router.delete(
    "/klasifikasi/kategori/{kategori_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_kategori(
    kategori_id: str,
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Hapus sebuah kategori custom."""
    user_id = uuid.UUID(current.user_id)
    try:
        cat_uuid = uuid.UUID(kategori_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="ID kategori tidak valid.")

    row = await crud.get_category(db, user_id, cat_uuid)
    if row is None:
        raise HTTPException(status_code=404, detail="Kategori tidak ditemukan.")

    await crud.delete_category(db, row)
    await db.commit()
    return None


# ═══════════════════════════════════════════════════════════════════════════
# TES KLASIFIKASI
# ═══════════════════════════════════════════════════════════════════════════
@router.post("/klasifikasi/tes", response_model=TesKlasifikasiOut)
async def tes_klasifikasi(
    payload: TesKlasifikasiIn,
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Coba klasifikasi keyword terhadap teks contoh.

    Berguna buat user biar bisa lihat berapa persen keyword-nya yang cocok
    sebelum keyword disimpan.
    """
    user_id = uuid.UUID(current.user_id)
    settings_row = await crud.get_settings(db, user_id)
    min_pct = (
        payload.min_keyword_percent
        if payload.min_keyword_percent is not None
        else (
            settings_row.min_keyword_percent
            if settings_row
            else DEFAULT_MIN_KEYWORD_PERCENT
        )
    )

    specs = await crud.build_specs(db, user_id)
    result = classify_by_keywords(payload.teks, specs, min_percent=min_pct)

    return TesKlasifikasiOut(
        label=result.label,
        confidence=result.confidence,
        is_valid=result.is_valid,
        alasan=result.alasan,
        keyword_cocok=result.keyword_cocok,
        skor_per_kategori=[
            SkorKategoriOut(
                nama=s.nama,
                persen=round(s.persen, 2),
                keyword_cocok=s.keyword_cocok,
                total_keyword=s.total_keyword,
            )
            for s in result.skor_per_kategori
        ],
        min_keyword_percent=min_pct,
    )


# ═══════════════════════════════════════════════════════════════════════════
# RINCIAN KLASIFIKASI DOKUMEN
# ═══════════════════════════════════════════════════════════════════════════
@router.get("/klasifikasi/rincian/{dokumen_id}")
async def get_rincian(
    dokumen_id: str,
    current: CurrentUser = Depends(require_web_user),
    db: AsyncSession = Depends(get_db),
):
    """Jejak penilaian keyword untuk sebuah dokumen milik user.

    Kalau dokumen ini diklasifikasi saat mode model, ``rincian`` = null.
    """
    user_id = uuid.UUID(current.user_id)
    try:
        doc_uuid = uuid.UUID(dokumen_id)
    except ValueError:
        raise HTTPException(status_code=400, detail="ID dokumen tidak valid.")

    row = await crud.get_detail(db, doc_uuid)
    if row is None:
        return {"rincian": None}
    # Jangan bocorkan rincian dokumen user lain.
    if row.id_user != user_id:
        raise HTTPException(status_code=404, detail="Dokumen tidak ditemukan.")

    return {
        "rincian": {
            "mode": row.mode,
            "kategori_terpilih": row.kategori_terpilih,
            "persen_kecocokan": row.persen_kecocokan,
            "keyword_cocok": list(row.keyword_cocok or []),
            "rincian_kategori": list(row.rincian_kategori or []),
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
    }
